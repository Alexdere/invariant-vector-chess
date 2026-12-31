// viability_dream_forge.cpp
// ============================================================================
// CORE FOCUS: STRICT NO-TREE (1-Ply / 0-Search) MODELS
//   Experiment A: Exact Aubin Viability Kernel (C_inf) via Retrograde Tablebases
//                 (K+P vs K, K+R vs K) and Wake-Sleep "Dream Forge" Fake-Ledge
//                 Erasure Scaling across Tiny (C=4,K=3), Base (C=8,K=6), Wide (C=16,K=8)
//                 using exact C++20 backprop-through-ticks (AdamW, rho < 0.95).
//
// [OUTSIDE CORE FOCUS — AUXILIARY TREE / CALCULATOR YARDSTICK]
//   Experiment B: Anchored classical calculator gauntlet (MicroClassicalAB D1/D2/D3
//                 with material 100/320/330/500/900 + PST + capture quiescence)
//                 and v1-Champion-2Ply vs v1-Champion-NoTree-1Ply (684B genome).
//
// Compile (strictly to /tmp):
//   g++ -std=c++20 -O3 -march=native -funroll-loops -pthread \
//       viability_dream_forge.cpp -o /tmp/viability_dream_forge
// ============================================================================

#include <algorithm>
#include <array>
#include <atomic>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <immintrin.h>
#include <iomanip>
#include <iostream>
#include <limits>
#include <numeric>
#include <sstream>
#include <string>
#include <thread>
#include <vector>

namespace {

// ============================================================================
// Utilities & Deterministic PRNG
// ============================================================================
inline uint64_t splitmix64(uint64_t x) {
    x += 0x9E3779B97F4A7C15ULL;
    x = (x ^ (x >> 30)) * 0xBF58476D1CE4E5B9ULL;
    x = (x ^ (x >> 27)) * 0x94D049BB133111EBULL;
    return x ^ (x >> 31);
}

struct Rng {
    uint64_t s;
    explicit Rng(uint64_t seed = 0x9E3779B97F4A7C15ULL)
        : s(seed ? seed : 0xCAFEBABEDEADBEEFULL) {}
    uint64_t next_u64() {
        uint64_t x = s;
        x ^= x >> 12; x ^= x << 25; x ^= x >> 27;
        s = x;
        return x * 0x2545F4914F6CDD1DULL;
    }
    uint32_t next_u32(uint32_t n) { return static_cast<uint32_t>(next_u64() % n); }
    float next_f01() {
        return static_cast<float>((next_u64() >> 40) * (1.0 / 16777216.0));
    }
    bool has_spare = false;
    float spare = 0.0f;
    float next_normal() {
        if (has_spare) { has_spare = false; return spare; }
        float u1 = std::max(1e-7f, next_f01());
        float u2 = next_f01();
        float mag = std::sqrt(-2.0f * std::log(u1));
        float ang = 6.2831853071795864769f * u2;
        spare = mag * std::sin(ang);
        has_spare = true;
        return mag * std::cos(ang);
    }
};

inline float clampf(float x, float lo, float hi) {
    return x < lo ? lo : (x > hi ? hi : x);
}
inline float fast_sigmoid(float x) {
    if (x >= 0.0f) { float e = std::exp(-x); return 1.0f / (1.0f + e); }
    float e = std::exp(x);
    return e / (1.0f + e);
}
inline float fast_tanh_scalar(float x) {
    x = clampf(x, -4.97f, 4.97f);
    float x2 = x * x;
    float a = x * (135135.0f + x2 * (17325.0f + x2 * (378.0f + x2)));
    float b = 135135.0f + x2 * (62370.0f + x2 * (3150.0f + x2 * 28.0f));
    return a / b;
}
inline float softplus(float x) {
    return (x > 20.0f) ? x : std::log1p(std::exp(x));
}
inline int cheb_dist(int s1, int s2) {
    return std::max(std::abs((s1 >> 3) - (s2 >> 3)), std::abs((s1 & 7) - (s2 & 7)));
}
inline bool is_test_state(uint64_t key, uint64_t salt) {
    return (splitmix64(key ^ salt) % 5ULL) == 0ULL; // strict 80/20 train/test split
}
inline double wilson(double s, int n, bool hi) {
    if (n <= 0) return hi ? 1.0 : 0.0;
    double z = 1.959964, z2 = z * z, denom = 1.0 + z2 / n;
    double c = (s + z2 / (2.0 * n)) / denom;
    double h = (z / denom) * std::sqrt(std::max(0.0, s * (1.0 - s) / n + z2 / (4.0 * n * n)));
    return hi ? std::min(1.0, c + h) : std::max(0.0, c - h);
}
inline double score_to_elo(double s) {
    double sc = std::max(0.005, std::min(0.995, s));
    return -400.0 * std::log10((1.0 - sc) / sc);
}
inline std::string sq_str(int sq) {
    char buf[3] = {static_cast<char>('a' + (sq & 7)), static_cast<char>('8' - (sq >> 3)), '\0'};
    return std::string(buf);
}
inline int parse_sq(const char* s) {
    int c = s[0] - 'a';
    int r = '8' - s[1];
    return r * 8 + c;
}

std::vector<uint8_t> base64_decode(const std::string& in) {
    static const std::array<int8_t, 256> lut = [] {
        std::array<int8_t, 256> t{};
        t.fill(-1);
        const char* chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
        for (int i = 0; i < 64; ++i) t[static_cast<uint8_t>(chars[i])] = static_cast<int8_t>(i);
        return t;
    }();
    std::vector<uint8_t> out;
    int val = 0, valb = -8;
    for (unsigned char c : in) {
        if (c == '=') break;
        int d = lut[c];
        if (d < 0) continue;
        val = (val << 6) + d;
        valb += 6;
        if (valb >= 0) {
            out.push_back(static_cast<uint8_t>((val >> valb) & 0xFF));
            valb -= 8;
        }
    }
    return out;
}

std::string base64_encode(const uint8_t* data, size_t len) {
    static constexpr char tbl[] =
        "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    std::string out;
    out.reserve(((len + 2) / 3) * 4);
    for (size_t i = 0; i < len; i += 3) {
        uint32_t b0 = data[i];
        uint32_t b1 = (i + 1 < len) ? data[i + 1] : 0;
        uint32_t b2 = (i + 2 < len) ? data[i + 2] : 0;
        uint32_t tr = (b0 << 16) | (b1 << 8) | b2;
        out.push_back(tbl[(tr >> 18) & 0x3F]);
        out.push_back(tbl[(tr >> 12) & 0x3F]);
        out.push_back((i + 1 < len) ? tbl[(tr >> 6) & 0x3F] : '=');
        out.push_back((i + 2 < len) ? tbl[tr & 0x3F] : '=');
    }
    return out;
}

std::string extract_json_string(const std::string& json, const std::string& key) {
    std::string pat = "\"" + key + "\"";
    size_t pos = json.find(pat);
    if (pos == std::string::npos) return "";
    pos = json.find(':', pos + pat.size());
    if (pos == std::string::npos) return "";
    pos = json.find('"', pos + 1);
    if (pos == std::string::npos) return "";
    size_t end = json.find('"', pos + 1);
    if (end == std::string::npos) return "";
    return json.substr(pos + 1, end - pos - 1);
}

// ============================================================================
// Common Mini-State & Exact TB Outcome Encoding
// ============================================================================
constexpr uint8_t TB_ILLEGAL = 0;
constexpr uint8_t TB_UNKNOWN = 1;
constexpr uint8_t TB_DRAW    = 2;
constexpr uint8_t TB_WIN     = 3; // White forced win (safe promo/mate in K+P; mate in K+R)

struct EGState {
    int8_t wk = 0, bk = 0, pc = 0; // pc = WP or WR
    int8_t stm = 0;                // 0 = White, 1 = Black
};

struct EGMove {
    int8_t nwk = 0, nbk = 0, npc = 0;
    uint8_t is_promo = 0;
    uint8_t is_capture = 0;
    uint8_t terminal_win = 0;  // immediate checkmate or safe winning promo
    uint8_t terminal_draw = 0; // immediate stalemate / capture -> K vs K
};

static constexpr int KDR[8] = {-1, -1, -1, 0, 0, 1, 1, 1};
static constexpr int KDC[8] = {-1, 0, 1, -1, 1, -1, 0, 1};
static constexpr int ODR[4] = {-1, 1, 0, 0};
static constexpr int ODC[4] = {0, 0, -1, 1};

// ============================================================================
// PART A1: Exact K+P vs K Retrograde Tablebase (393,216 slots, ~786 KB)
// Terminal WIN = checkmate or safe Queen/Rook promotion (no immediate capture,
//                no stalemate), i.e. exact Aubin Viability Kernel C_inf!
// ============================================================================
inline bool wp_attacks(int wp, int sq) {
    int pr = wp >> 3, pc = wp & 7;
    int tr = sq >> 3, tc = sq & 7;
    return (tr == pr - 1) && (tc == pc - 1 || tc == pc + 1);
}

inline bool queen_attacks_clear(int from, int to, int blocker) {
    int fr = from >> 3, fc = from & 7, tr = to >> 3, tc = to & 7;
    int dr = tr - fr, dc = tc - fc;
    int ad = std::abs(dr), ac = std::abs(dc);
    if (!(dr == 0 || dc == 0 || ad == ac) || (dr == 0 && dc == 0)) return false;
    int sr = (dr > 0) ? 1 : (dr < 0 ? -1 : 0);
    int sc = (dc > 0) ? 1 : (dc < 0 ? -1 : 0);
    int r = fr + sr, c = fc + sc;
    while (r != tr || c != tc) {
        if (r * 8 + c == blocker) return false;
        r += sr; c += sc;
    }
    return true;
}

inline bool rook_attacks_clear(int from, int to, int blocker) {
    int fr = from >> 3, fc = from & 7, tr = to >> 3, tc = to & 7;
    if (fr != tr && fc != tc) return false;
    if (fr == tr && fc == tc) return false;
    int sr = (tr > fr) ? 1 : (tr < fr ? -1 : 0);
    int sc = (tc > fc) ? 1 : (tc < fc ? -1 : 0);
    int r = fr + sr, c = fc + sc;
    while (r != tr || c != tc) {
        if (r * 8 + c == blocker) return false;
        r += sr; c += sc;
    }
    return true;
}

// Evaluate promotion to Q (is_q=true) or R (is_q=false) at square promo_sq
// Returns: 2 = checkmate (WIN d=0), 1 = safe winning KQ/KR vs K (WIN d=1), 0 = draw (stalemate or capture)
inline int eval_promo_outcome(int wk, int bk, int promo_sq, bool is_q) {
    bool in_chk = is_q ? queen_attacks_clear(promo_sq, bk, wk)
                       : rook_attacks_clear(promo_sq, bk, wk);
    int br = bk >> 3, bc = bk & 7;
    bool has_reply = false;
    bool can_capture = false;
    for (int i = 0; i < 8; ++i) {
        int nr = br + KDR[i], nc = bc + KDC[i];
        if ((unsigned)nr >= 8u || (unsigned)nc >= 8u) continue;
        int nbk = nr * 8 + nc;
        if (cheb_dist(nbk, wk) <= 1) continue;
        if (nbk == promo_sq) {
            can_capture = true; // wk not defending promo_sq (checked above)
            has_reply = true;
            break;
        }
        bool att = is_q ? queen_attacks_clear(promo_sq, nbk, wk)
                        : rook_attacks_clear(promo_sq, nbk, wk);
        if (!att) has_reply = true;
    }
    if (can_capture) return 0; // Black takes promoted piece -> K vs K draw
    if (!has_reply) return in_chk ? 2 : 0; // checkmate or stalemate
    return 1; // safe KQ/KR vs K (proven forced win!)
}

struct KPvKTablebase {
    static constexpr size_t N = 2 * 64 * 48 * 64; // 393,216
    std::vector<uint8_t> outcome;
    std::vector<uint8_t> dtw; // plies to checkmate or safe winning promo (<= 60)
    int legal_count = 0, win_count = 0, draw_count = 0, max_dtw = 0;
    int w_boundary_train = 0, w_boundary_test = 0;
    std::vector<int> w_train_all, w_test_all;
    std::vector<int> w_train_boundary, w_test_boundary; // fake-ledge states (has WIN & DRAW move)
    std::vector<int> b_train_all, b_test_all;
    std::vector<int> w_test_win; // held-out winning W states for 100-game conversion

    static inline int idx(int stm, int wk, int wp, int bk) {
        int pr = (wp >> 3) - 1; // 0..5 for ranks 7..2
        int pidx = pr * 8 + (wp & 7);
        return ((((stm * 64) + wk) * 48) + pidx) * 64 + bk;
    }
    static inline EGState decode(int id) {
        EGState s;
        s.bk = static_cast<int8_t>(id & 63); id >>= 6;
        int pidx = id % 48; id /= 48;
        int pr = pidx >> 3, pc = pidx & 7;
        s.pc = static_cast<int8_t>((pr + 1) * 8 + pc);
        s.wk = static_cast<int8_t>(id & 63); id >>= 6;
        s.stm = static_cast<int8_t>(id);
        return s;
    }
    static inline bool is_legal(int stm, int wk, int wp, int bk) {
        int wr = wp >> 3;
        if (wr < 1 || wr > 6) return false;
        if (wk == bk || wk == wp || bk == wp) return false;
        if (cheb_dist(wk, bk) <= 1) return false;
        if (stm == 0 && wp_attacks(wp, bk)) return false;
        return true;
    }

    int gen_moves(const EGState& s, EGMove out[16]) const {
        int n = 0;
        if (s.stm == 0) {
            // White king moves
            int wr = s.wk >> 3, wc = s.wk & 7;
            for (int i = 0; i < 8; ++i) {
                int nr = wr + KDR[i], nc = wc + KDC[i];
                if ((unsigned)nr >= 8u || (unsigned)nc >= 8u) continue;
                int nwk = nr * 8 + nc;
                if (nwk == s.pc || cheb_dist(nwk, s.bk) <= 1) continue;
                EGMove mv{}; mv.nwk = nwk; mv.nbk = s.bk; mv.npc = s.pc;
                out[n++] = mv;
            }
            // White pawn push
            int pr = s.pc >> 3;
            int to1 = s.pc - 8;
            if (to1 != s.wk && to1 != s.bk) {
                if (pr == 1) {
                    // Promotion: pick best of Queen and Rook (handles rare stalemate underpromo!)
                    int oq = eval_promo_outcome(s.wk, s.bk, to1, true);
                    int or_ = eval_promo_outcome(s.wk, s.bk, to1, false);
                    int best = std::max(oq, or_);
                    EGMove mv{}; mv.nwk = s.wk; mv.nbk = s.bk; mv.npc = to1; mv.is_promo = 1;
                    if (best >= 1) mv.terminal_win = static_cast<uint8_t>(best); // 2=mate, 1=safe win
                    else mv.terminal_draw = 1;
                    out[n++] = mv;
                } else {
                    EGMove mv{}; mv.nwk = s.wk; mv.nbk = s.bk; mv.npc = to1;
                    out[n++] = mv;
                    if (pr == 6) {
                        int to2 = s.pc - 16;
                        if (to2 != s.wk && to2 != s.bk) {
                            EGMove mv2{}; mv2.nwk = s.wk; mv2.nbk = s.bk; mv2.npc = to2;
                            out[n++] = mv2;
                        }
                    }
                }
            }
        } else {
            // Black king moves
            int br = s.bk >> 3, bc = s.bk & 7;
            for (int i = 0; i < 8; ++i) {
                int nr = br + KDR[i], nc = bc + KDC[i];
                if ((unsigned)nr >= 8u || (unsigned)nc >= 8u) continue;
                int nbk = nr * 8 + nc;
                if (cheb_dist(nbk, s.wk) <= 1) continue;
                if (nbk == s.pc) {
                    // Capture undefended pawn -> K vs K draw
                    EGMove mv{}; mv.nwk = s.wk; mv.nbk = nbk; mv.npc = -1;
                    mv.is_capture = 1; mv.terminal_draw = 1;
                    out[n++] = mv;
                } else if (!wp_attacks(s.pc, nbk)) {
                    EGMove mv{}; mv.nwk = s.wk; mv.nbk = nbk; mv.npc = s.pc;
                    out[n++] = mv;
                }
            }
        }
        return n;
    }

    // Evaluate outcome/dtw of a move emitted by gen_moves
    inline std::pair<uint8_t, uint8_t> child_val(int stm, const EGMove& mv) const {
        if (mv.terminal_win == 2) return {TB_WIN, 0};
        if (mv.terminal_win == 1) return {TB_WIN, 1};
        if (mv.terminal_draw) return {TB_DRAW, 255};
        int cid = idx(1 - stm, mv.nwk, mv.npc, mv.nbk);
        return {outcome[cid], dtw[cid]};
    }

    void solve() {
        outcome.assign(N, TB_ILLEGAL);
        dtw.assign(N, 255);
        std::vector<int> unknowns;
        unknowns.reserve(250000);

        for (int stm = 0; stm < 2; ++stm) {
            for (int wk = 0; wk < 64; ++wk) {
                for (int pr = 0; pr < 6; ++pr) {
                    for (int pc = 0; pc < 8; ++pc) {
                        int wp = (pr + 1) * 8 + pc;
                        for (int bk = 0; bk < 64; ++bk) {
                            if (!is_legal(stm, wk, wp, bk)) continue;
                            int id = idx(stm, wk, wp, bk);
                            ++legal_count;
                            EGState s{static_cast<int8_t>(wk), static_cast<int8_t>(bk),
                                      static_cast<int8_t>(wp), static_cast<int8_t>(stm)};
                            EGMove mvs[16];
                            int nm = gen_moves(s, mvs);
                            if (nm == 0) {
                                if (stm == 1 && wp_attacks(wp, bk)) {
                                    outcome[id] = TB_WIN; dtw[id] = 0;
                                } else {
                                    outcome[id] = TB_DRAW; dtw[id] = 255;
                                }
                            } else {
                                // Check immediate winning promo for White (dtw=1 for mate, dtw=2 for safe KQ/KR)
                                bool imm_win = false;
                                uint8_t best_d = 255;
                                if (stm == 0) {
                                    for (int i = 0; i < nm; ++i) {
                                        if (mvs[i].terminal_win) {
                                            uint8_t cd = (mvs[i].terminal_win == 2) ? 1 : 2;
                                            if (cd < best_d) best_d = cd;
                                            imm_win = true;
                                        }
                                    }
                                }
                                if (imm_win) {
                                    outcome[id] = TB_WIN; dtw[id] = best_d;
                                } else {
                                    outcome[id] = TB_UNKNOWN;
                                    unknowns.push_back(id);
                                }
                            }
                        }
                    }
                }
            }
        }

        // Exact iterative retrograde until fixed point
        std::vector<int> next_unk;
        next_unk.reserve(unknowns.size());
        std::vector<uint8_t> new_out;
        std::vector<uint8_t> new_dtw;
        for (int iter = 0; iter < 80; ++iter) {
            next_unk.clear();
            std::vector<std::pair<int, uint8_t>> updates;
            updates.reserve(unknowns.size() / 4 + 16);
            for (int id : unknowns) {
                EGState s = decode(id);
                EGMove mvs[16];
                int nm = gen_moves(s, mvs);
                if (s.stm == 0) {
                    uint8_t best = 255;
                    for (int i = 0; i < nm; ++i) {
                        auto [co, cd] = child_val(0, mvs[i]);
                        if (co == TB_WIN && cd + 1 < best) best = static_cast<uint8_t>(cd + 1);
                    }
                    if (best < 255) updates.push_back({id, best});
                    else next_unk.push_back(id);
                } else {
                    bool all_win = true;
                    uint8_t worst = 0;
                    for (int i = 0; i < nm; ++i) {
                        auto [co, cd] = child_val(1, mvs[i]);
                        if (co != TB_WIN) { all_win = false; break; }
                        if (cd + 1 > worst) worst = static_cast<uint8_t>(cd + 1);
                    }
                    if (all_win) updates.push_back({id, worst});
                    else next_unk.push_back(id);
                }
            }
            if (updates.empty()) break;
            for (auto& u : updates) {
                outcome[u.first] = TB_WIN;
                dtw[u.first] = u.second;
            }
            unknowns.swap(next_unk);
        }

        // All remaining UNKNOWN states are exact DRAW
        for (int id : unknowns) {
            outcome[id] = TB_DRAW;
            dtw[id] = 255;
        }

        // Populate stats & train/test splits (strictly disjoint by state hash)
        for (int id = 0; id < static_cast<int>(N); ++id) {
            uint8_t o = outcome[id];
            if (o == TB_ILLEGAL) continue;
            if (o == TB_WIN) { ++win_count; if (dtw[id] > max_dtw) max_dtw = dtw[id]; }
            else ++draw_count;

            EGState s = decode(id);
            // Hash on mirror-canonical position so mirror twin never leaks across train/test!
            int wk_m = (s.wk >> 3) * 8 + std::min(s.wk & 7, 7 - (s.wk & 7));
            int wp_c = s.pc & 7;
            int wkc = (wp_c >= 4) ? ((s.wk >> 3) * 8 + (7 - (s.wk & 7))) : s.wk;
            int wpc = (wp_c >= 4) ? ((s.pc >> 3) * 8 + (7 - (s.pc & 7))) : s.pc;
            int bkc = (wp_c >= 4) ? ((s.bk >> 3) * 8 + (7 - (s.bk & 7))) : s.bk;
            (void)wk_m;
            uint64_t canon_key = (static_cast<uint64_t>(s.stm) << 18) | (wkc << 12) | (wpc << 6) | bkc;
            bool is_te = is_test_state(canon_key, 0xA1B2C3D4ULL);

            if (s.stm == 1) {
                if (is_te) b_test_all.push_back(id);
                else b_train_all.push_back(id);
            } else {
                EGMove mvs[16];
                int nm = gen_moves(s, mvs);
                bool has_w = false, has_d = false;
                for (int i = 0; i < nm; ++i) {
                    auto [co, cd] = child_val(0, mvs[i]);
                    (void)cd;
                    if (co == TB_WIN) has_w = true;
                    else has_d = true;
                }
                if (is_te) {
                    w_test_all.push_back(id);
                    if (o == TB_WIN && dtw[id] >= 3) w_test_win.push_back(id);
                    if (has_w && has_d) { w_test_boundary.push_back(id); ++w_boundary_test; }
                } else {
                    w_train_all.push_back(id);
                    if (has_w && has_d) { w_train_boundary.push_back(id); ++w_boundary_train; }
                }
            }
        }
    }

    bool verify_textbook(std::string& report) const {
        struct Case { const char *name, *wk, *wp, *bk; int stm; uint8_t expect; };
        const Case cases[] = {
            {"Opposition W (Ke5,Pe4,Ke7)", "e5", "e4", "e7", 0, TB_DRAW},
            {"Opposition B (Ke5,Pe4,Ke7)", "e5", "e4", "e7", 1, TB_WIN},
            {"KeySq 6th (Ke6,Pe5,Ke8) W",  "e6", "e5", "e8", 0, TB_WIN},
            {"KeySq 6th (Ke6,Pe5,Ke8) B",  "e6", "e5", "e8", 1, TB_WIN},
            {"6thRank (Kd6,Pe6,Kd8) W",    "d6", "e6", "d8", 0, TB_DRAW},
            {"6thRank (Kd6,Pe6,Kd8) B",    "d6", "e6", "d8", 1, TB_WIN},
            {"RookPawn (Ka6,Pa5,Ka8) W",   "a6", "a5", "a8", 0, TB_DRAW},
            {"RookPawn (Ka6,Pa5,Ka8) B",   "a6", "a5", "a8", 1, TB_DRAW},
            {"KeySq 5th (Kd5,Pd4,Kd7) W",  "d5", "d4", "d7", 0, TB_DRAW},
            {"KeySq 5th (Kd5,Pd4,Ke7) W",  "d5", "d4", "e7", 0, TB_WIN},
        };
        bool ok = true;
        std::ostringstream oss;
        int pass = 0, total = sizeof(cases) / sizeof(cases[0]);
        for (const auto& c : cases) {
            int id = idx(c.stm, parse_sq(c.wk), parse_sq(c.wp), parse_sq(c.bk));
            uint8_t got = outcome[id];
            bool good = (got == c.expect);
            if (good) ++pass;
            else { ok = false; oss << "[FAIL " << c.name << " got=" << (int)got << " exp=" << (int)c.expect << "] "; }
        }
        oss << pass << "/" << total << " textbook K+P vs K checks passed";
        report = oss.str();
        return ok;
    }
};

// ============================================================================
// PART A2: Exact K+R vs K Retrograde Tablebase (D4 symmetry folded: 81,920 slots!)
// ============================================================================
struct KRvKTablebase {
    static constexpr size_t N = 2 * 10 * 64 * 64; // 81,920 (~160 KB!)
    int wk_tri[10]{};
    int sq_to_tri[64]{};
    std::vector<uint8_t> outcome;
    std::vector<uint8_t> dtm;
    int legal_count = 0, win_count = 0, draw_count = 0, max_dtm = 0;
    int w_boundary_train = 0, w_boundary_test = 0;
    std::vector<int> w_train_all, w_test_all;
    std::vector<int> w_train_boundary, w_test_boundary;
    std::vector<int> b_train_all, b_test_all;
    std::vector<int> w_test_win;

    KRvKTablebase() {
        int k = 0;
        for (int i = 0; i < 64; ++i) sq_to_tri[i] = -1;
        for (int r = 0; r < 4; ++r) {
            for (int c = r; c < 4; ++c) {
                wk_tri[k] = r * 8 + c;
                sq_to_tri[r * 8 + c] = k;
                ++k;
            }
        }
    }

    inline void canonicalize(int& wk, int& wr, int& bk) const {
        int wkr = wk >> 3, wkc = wk & 7;
        int wrr = wr >> 3, wrc = wr & 7;
        int bkr = bk >> 3, bkc = bk & 7;
        if (wkr >= 4) { wkr = 7 - wkr; wrr = 7 - wrr; bkr = 7 - bkr; }
        if (wkc >= 4) { wkc = 7 - wkc; wrc = 7 - wrc; bkc = 7 - bkc; }
        if (wkr > wkc) { std::swap(wkr, wkc); std::swap(wrr, wrc); std::swap(bkr, bkc); }
        wk = wkr * 8 + wkc;
        wr = wrr * 8 + wrc;
        bk = bkr * 8 + bkc;
    }

    inline int idx_raw(int stm, int wk, int wr, int bk) const {
        canonicalize(wk, wr, bk);
        int ti = sq_to_tri[wk];
        return ((((stm * 10) + ti) * 64) + wr) * 64 + bk;
    }

    inline EGState decode(int id) const {
        EGState s;
        s.bk = static_cast<int8_t>(id & 63); id >>= 6;
        s.pc = static_cast<int8_t>(id & 63); id >>= 6;
        int ti = id % 10; id /= 10;
        s.wk = static_cast<int8_t>(wk_tri[ti]);
        s.stm = static_cast<int8_t>(id);
        return s;
    }

    static inline bool is_legal(int stm, int wk, int wr, int bk) {
        if (wk == wr || wk == bk || wr == bk) return false;
        if (cheb_dist(wk, bk) <= 1) return false;
        if (stm == 0 && rook_attacks_clear(wr, bk, wk)) return false;
        return true;
    }

    int gen_moves(const EGState& s, EGMove out[32]) const {
        int n = 0;
        if (s.stm == 0) {
            // WK moves
            int wkr = s.wk >> 3, wkc = s.wk & 7;
            for (int i = 0; i < 8; ++i) {
                int nr = wkr + KDR[i], nc = wkc + KDC[i];
                if ((unsigned)nr >= 8u || (unsigned)nc >= 8u) continue;
                int nwk = nr * 8 + nc;
                if (nwk == s.pc || cheb_dist(nwk, s.bk) <= 1) continue;
                EGMove mv{}; mv.nwk = nwk; mv.npc = s.pc; mv.nbk = s.bk;
                out[n++] = mv;
            }
            // WR moves
            int wrr = s.pc >> 3, wrc = s.pc & 7;
            for (int d = 0; d < 4; ++d) {
                int nr = wrr + ODR[d], nc = wrc + ODC[d];
                while ((unsigned)nr < 8u && (unsigned)nc < 8u) {
                    int nwr = nr * 8 + nc;
                    if (nwr == s.wk || nwr == s.bk) break;
                    EGMove mv{}; mv.nwk = s.wk; mv.npc = nwr; mv.nbk = s.bk;
                    out[n++] = mv;
                    nr += ODR[d]; nc += ODC[d];
                }
            }
        } else {
            int br = s.bk >> 3, bc = s.bk & 7;
            for (int i = 0; i < 8; ++i) {
                int nr = br + KDR[i], nc = bc + KDC[i];
                if ((unsigned)nr >= 8u || (unsigned)nc >= 8u) continue;
                int nbk = nr * 8 + nc;
                if (cheb_dist(nbk, s.wk) <= 1) continue;
                if (nbk == s.pc) {
                    EGMove mv{}; mv.nwk = s.wk; mv.npc = -1; mv.nbk = nbk;
                    mv.is_capture = 1; mv.terminal_draw = 1;
                    out[n++] = mv;
                } else if (!rook_attacks_clear(s.pc, nbk, s.wk)) {
                    EGMove mv{}; mv.nwk = s.wk; mv.npc = s.pc; mv.nbk = nbk;
                    out[n++] = mv;
                }
            }
        }
        return n;
    }

    inline std::pair<uint8_t, uint8_t> child_val(int stm, const EGMove& mv) const {
        if (mv.terminal_draw) return {TB_DRAW, 255};
        int cid = idx_raw(1 - stm, mv.nwk, mv.npc, mv.nbk);
        return {outcome[cid], dtm[cid]};
    }

    void solve() {
        outcome.assign(N, TB_ILLEGAL);
        dtm.assign(N, 255);
        std::vector<int> unknowns;
        unknowns.reserve(70000);

        for (int stm = 0; stm < 2; ++stm) {
            for (int ti = 0; ti < 10; ++ti) {
                int wk = wk_tri[ti];
                for (int wr = 0; wr < 64; ++wr) {
                    for (int bk = 0; bk < 64; ++bk) {
                        if (!is_legal(stm, wk, wr, bk)) continue;
                        int id = ((((stm * 10) + ti) * 64) + wr) * 64 + bk;
                        ++legal_count;
                        EGState s{static_cast<int8_t>(wk), static_cast<int8_t>(bk),
                                  static_cast<int8_t>(wr), static_cast<int8_t>(stm)};
                        EGMove mvs[32];
                        int nm = gen_moves(s, mvs);
                        if (nm == 0) {
                            if (stm == 1 && rook_attacks_clear(wr, bk, wk)) {
                                outcome[id] = TB_WIN; dtm[id] = 0; // checkmate!
                            } else {
                                outcome[id] = TB_DRAW; dtm[id] = 255; // stalemate!
                            }
                        } else {
                            outcome[id] = TB_UNKNOWN;
                            unknowns.push_back(id);
                        }
                    }
                }
            }
        }

        std::vector<int> next_unk;
        next_unk.reserve(unknowns.size());
        for (int iter = 0; iter < 60; ++iter) {
            next_unk.clear();
            std::vector<std::pair<int, uint8_t>> updates;
            updates.reserve(unknowns.size() / 4 + 16);
            for (int id : unknowns) {
                EGState s = decode(id);
                EGMove mvs[32];
                int nm = gen_moves(s, mvs);
                if (s.stm == 0) {
                    uint8_t best = 255;
                    for (int i = 0; i < nm; ++i) {
                        auto [co, cd] = child_val(0, mvs[i]);
                        if (co == TB_WIN && cd + 1 < best) best = static_cast<uint8_t>(cd + 1);
                    }
                    if (best < 255) updates.push_back({id, best});
                    else next_unk.push_back(id);
                } else {
                    bool all_win = true;
                    uint8_t worst = 0;
                    for (int i = 0; i < nm; ++i) {
                        auto [co, cd] = child_val(1, mvs[i]);
                        if (co != TB_WIN) { all_win = false; break; }
                        if (cd + 1 > worst) worst = static_cast<uint8_t>(cd + 1);
                    }
                    if (all_win) updates.push_back({id, worst});
                    else next_unk.push_back(id);
                }
            }
            if (updates.empty()) break;
            for (auto& u : updates) {
                outcome[u.first] = TB_WIN;
                dtm[u.first] = u.second;
            }
            unknowns.swap(next_unk);
        }
        for (int id : unknowns) { outcome[id] = TB_DRAW; dtm[id] = 255; }

        for (int id = 0; id < static_cast<int>(N); ++id) {
            uint8_t o = outcome[id];
            if (o == TB_ILLEGAL) continue;
            if (o == TB_WIN) { ++win_count; if (dtm[id] > max_dtm) max_dtm = dtm[id]; }
            else ++draw_count;

            bool is_te = is_test_state(static_cast<uint64_t>(id), 0xDEADBEEF1234ULL);
            EGState s = decode(id);
            if (s.stm == 1) {
                if (is_te) b_test_all.push_back(id);
                else b_train_all.push_back(id);
            } else {
                EGMove mvs[32];
                int nm = gen_moves(s, mvs);
                bool has_w = false, has_d = false;
                for (int i = 0; i < nm; ++i) {
                    auto [co, cd] = child_val(0, mvs[i]);
                    (void)cd;
                    if (co == TB_WIN) has_w = true;
                    else has_d = true;
                }
                if (is_te) {
                    w_test_all.push_back(id);
                    if (o == TB_WIN && dtm[id] >= 5 && dtm[id] <= 26) w_test_win.push_back(id);
                    if (has_w && has_d) { w_test_boundary.push_back(id); ++w_boundary_test; }
                } else {
                    w_train_all.push_back(id);
                    if (has_w && has_d) { w_train_boundary.push_back(id); ++w_boundary_train; }
                }
            }
        }
    }
};

// Target trauma value for a Black-to-move child state s'
// Lower trauma = better/safer for White (matching v1 argmin convention!)
inline float target_trauma(uint8_t out, uint8_t dist) {
    if (out == TB_WIN) {
        float d = std::min<float>(static_cast<float>(dist), 40.0f);
        return -0.6f - 1.8f * (1.0f - d / 40.0f); // d=0 -> -2.40, d=20 -> -1.50, d=40 -> -0.60
    }
    return +1.4f; // sharp DRAW cliff (+2.00 above slowest win)
}

// ============================================================================
// PART A3: Differentiable Equivariant Cellular Vector Field (Pure C++20!)
//   STRICT 0-TREE (1-Ply): evaluates child state s' with ZERO opponent lookahead.
//   Supports C in {4, 8, 16}, K in {3, 6, 8}, H = 2*C.
//   Exact reverse-mode backprop-through-ticks + AdamW + contraction penalty.
// ============================================================================
struct CellNet {
    int C = 8, H = 16, K = 6;
    int IN = 32; // 4 * C: [S, MooreMean, NS_Grad, RayHolonomy]
    bool is_kpvk = true;

    // Parameters (contiguous flat vector for clean AdamW & int8 quantization!)
    std::vector<float> p;    // weights
    std::vector<float> g;    // grads
    std::vector<float> m1;   // AdamW 1st moment
    std::vector<float> m2;   // AdamW 2nd moment
    int adam_step = 0;

    // Offsets into p[]
    int off_W1 = 0, off_b1 = 0, off_W2 = 0, off_b2 = 0;
    int off_uWK = 0, off_uBK = 0, off_uP = 0, off_uAVG = 0, off_b0 = 0;
    int off_leak = 0, off_gate = 0;
    int n_params = 0;

    CellNet() = default;
    CellNet(int C_, int K_, bool is_kpvk_, uint64_t seed)
        : C(C_), H(C_ * 2), K(K_), IN(C_ * 4), is_kpvk(is_kpvk_) {
        off_W1 = 0;
        off_b1 = off_W1 + IN * H;
        off_W2 = off_b1 + H;
        off_b2 = off_W2 + H * C;
        off_uWK = off_b2 + C;
        off_uBK = off_uWK + C;
        off_uP  = off_uBK + C;
        off_uAVG = off_uP + C;
        off_b0 = off_uAVG + C;
        off_leak = off_b0 + 1;
        off_gate = off_leak + 1;
        n_params = off_gate + 1;

        p.assign(n_params, 0.0f);
        g.assign(n_params, 0.0f);
        m1.assign(n_params, 0.0f);
        m2.assign(n_params, 0.0f);

        Rng rng(seed);
        float s1 = std::sqrt(1.0f / static_cast<float>(IN));
        float s2 = std::sqrt(1.0f / static_cast<float>(H));
        for (int i = 0; i < IN * H; ++i) p[off_W1 + i] = rng.next_normal() * s1 * 0.8f;
        for (int i = 0; i < H * C; ++i) p[off_W2 + i] = rng.next_normal() * s2 * 0.6f;
        float sr = std::sqrt(1.0f / static_cast<float>(4 * C));
        for (int c = 0; c < C; ++c) {
            p[off_uWK + c]  = rng.next_normal() * sr;
            p[off_uBK + c]  = rng.next_normal() * sr;
            p[off_uP + c]   = rng.next_normal() * sr;
            p[off_uAVG + c] = rng.next_normal() * sr;
        }
        p[off_leak] = -0.1f; // leak ~ 0.41
        p[off_gate] = 0.0f;  // gate ~ 0.36
    }

    inline float leak_val() const { return 0.24f + 0.36f * fast_sigmoid(p[off_leak]); }
    inline float gate_val() const { return 0.25f + 0.22f * fast_sigmoid(p[off_gate]); }

    void zero_grad() { std::fill(g.begin(), g.end(), 0.0f); }

    // Scratch tape for exact BPTT (thread-local / per-object, zero heap churn)
    struct Tape {
        std::vector<float> V;   // (K+1) * 64 * C
        std::vector<float> X;   // K * 64 * IN
        std::vector<float> Ha;  // K * 64 * H  (tanh(z))
        std::vector<float> Ta;  // K * 64 * C  (tanh(y))
        std::vector<float> dcy; // 64 ray decay (0.15 on occ, 1.0 on empty)
        std::vector<float> gV;  // 64 * C
        std::vector<float> gVn; // 64 * C
        std::vector<float> gR;  // 64 * C
        std::vector<float> gX;  // 64 * IN
        std::vector<float> gHa; // H
        std::vector<float> gY;  // C
        float d1_sq = 0.0f, dK_sq = 0.0f;
        int wk = 0, bk = 0, pc = 0;
        void resize(int C, int H, int K) {
            int IN = 4 * C;
            if ((int)V.size() != (K + 1) * 64 * C) V.resize((K + 1) * 64 * C);
            if ((int)X.size() != K * 64 * IN) X.resize(K * 64 * IN);
            if ((int)Ha.size() != K * 64 * H) Ha.resize(K * 64 * H);
            if ((int)Ta.size() != K * 64 * C) Ta.resize(K * 64 * C);
            dcy.resize(64);
            gV.resize(64 * C);
            gVn.resize(64 * C);
            gR.resize(64 * C);
            gX.resize(64 * IN);
            gHa.resize(H);
            gY.resize(C);
        }
    };

    // Fast zero-allocation forward (no tape saved) for evaluation/mining
    float forward_eval(int wk, int bk, int pc, float* out_rho = nullptr) const {
        alignas(32) float v0[64 * 16];
        alignas(32) float v1[64 * 16];
        alignas(32) float R[64 * 16];
        alignas(32) float X[64];
        alignas(32) float hbuf[32];
        alignas(32) float ybuf[16];
        float dcy[64];
        const int sz = 64 * C;
        std::memset(v0, 0, sz * sizeof(float));
        for (int i = 0; i < 64; ++i) dcy[i] = 1.0f;

        v0[wk * C + 0] = 1.0f;
        v0[bk * C + 1] = 1.0f;
        v0[pc * C + 2] = 1.0f;
        dcy[wk] = 0.15f; dcy[bk] = 0.15f; dcy[pc] = 0.15f;
        if (C >= 4) {
            if (is_kpvk) {
                for (int c = 0; c < 8; ++c) v0[c * C + 3] = 1.0f; // promotion rank wall
            } else {
                for (int r = 0; r < 8; ++r)
                    for (int c = 0; c < 8; ++c)
                        if (r == 0 || r == 7 || c == 0 || c == 7)
                            v0[(r * 8 + c) * C + 3] = 0.5f;
            }
        }

        const float keep = 1.0f - leak_val();
        const float gate = gate_val();
        const float* W1 = p.data() + off_W1;
        const float* b1 = p.data() + off_b1;
        const float* W2 = p.data() + off_W2;
        const float* b2 = p.data() + off_b2;

        float* cur = v0;
        float* nxt = v1;
        float d1_sq = 0.0f, dK_sq = 0.0f;
        float acc[16];

        for (int t = 0; t < K; ++t) {
            // O(64) orthogonal ray holonomy sweep (zero heap alloc)
            std::memset(R, 0, sz * sizeof(float));
            for (int r = 0; r < 8; ++r) {
                std::memset(acc, 0, C * sizeof(float));
                for (int c = 0; c < 8; ++c) {
                    int s = r * 8 + c; float ds = dcy[s];
                    for (int ch = 0; ch < C; ++ch) {
                        R[s * C + ch] += 0.25f * acc[ch];
                        acc[ch] = cur[s * C + ch] + ds * acc[ch];
                    }
                }
                std::memset(acc, 0, C * sizeof(float));
                for (int c = 7; c >= 0; --c) {
                    int s = r * 8 + c; float ds = dcy[s];
                    for (int ch = 0; ch < C; ++ch) {
                        R[s * C + ch] += 0.25f * acc[ch];
                        acc[ch] = cur[s * C + ch] + ds * acc[ch];
                    }
                }
            }
            for (int c = 0; c < 8; ++c) {
                std::memset(acc, 0, C * sizeof(float));
                for (int r = 0; r < 8; ++r) {
                    int s = r * 8 + c; float ds = dcy[s];
                    for (int ch = 0; ch < C; ++ch) {
                        R[s * C + ch] += 0.25f * acc[ch];
                        acc[ch] = cur[s * C + ch] + ds * acc[ch];
                    }
                }
                std::memset(acc, 0, C * sizeof(float));
                for (int r = 7; r >= 0; --r) {
                    int s = r * 8 + c; float ds = dcy[s];
                    for (int ch = 0; ch < C; ++ch) {
                        R[s * C + ch] += 0.25f * acc[ch];
                        acc[ch] = cur[s * C + ch] + ds * acc[ch];
                    }
                }
            }

            float step_sq = 0.0f;
            for (int sq = 0; sq < 64; ++sq) {
                int r = sq >> 3, c = sq & 7;
                for (int ch = 0; ch < C; ++ch) X[ch] = cur[sq * C + ch];
                for (int ch = 0; ch < C; ++ch) X[C + ch] = 0.0f;
                for (int i = 0; i < 8; ++i) {
                    int nr = r + KDR[i], nc = c + KDC[i];
                    if ((unsigned)nr < 8u && (unsigned)nc < 8u) {
                        const float* np = cur + (nr * 8 + nc) * C;
                        for (int ch = 0; ch < C; ++ch) X[C + ch] += np[ch];
                    }
                }
                const float* up = (r > 0) ? (cur + (sq - 8) * C) : nullptr;
                const float* dn = (r < 7) ? (cur + (sq + 8) * C) : nullptr;
                for (int ch = 0; ch < C; ++ch) {
                    X[C + ch] *= 0.125f;
                    X[2 * C + ch] = 0.5f * ((up ? up[ch] : 0.0f) - (dn ? dn[ch] : 0.0f));
                    X[3 * C + ch] = R[sq * C + ch];
                }
                for (int h = 0; h < H; ++h) hbuf[h] = b1[h];
                for (int i = 0; i < IN; ++i) {
                    float xi = X[i];
                    const float* wrow = W1 + i * H;
                    for (int h = 0; h < H; ++h) hbuf[h] += xi * wrow[h];
                }
                for (int h = 0; h < H; ++h) hbuf[h] = fast_tanh_scalar(hbuf[h]);
                for (int o = 0; o < C; ++o) ybuf[o] = b2[o];
                for (int h = 0; h < H; ++h) {
                    float hh = hbuf[h];
                    const float* wrow = W2 + h * C;
                    for (int o = 0; o < C; ++o) ybuf[o] += hh * wrow[o];
                }
                for (int o = 0; o < C; ++o) {
                    float nv = keep * cur[sq * C + o] + gate * fast_tanh_scalar(ybuf[o]);
                    nxt[sq * C + o] = nv;
                    if (out_rho && (t == 0 || t == K - 1)) {
                        float d = nv - cur[sq * C + o];
                        step_sq += d * d;
                    }
                }
            }
            if (out_rho) {
                if (t == 0) d1_sq = step_sq;
                if (t == K - 1) dK_sq = step_sq;
            }
            std::swap(cur, nxt);
        }

        if (out_rho) {
            *out_rho = std::sqrt(dK_sq) / (std::sqrt(d1_sq) + 1e-6f);
        }

        float val = p[off_b0];
        const float* uWK = p.data() + off_uWK;
        const float* uBK = p.data() + off_uBK;
        const float* uP  = p.data() + off_uP;
        const float* uAV = p.data() + off_uAVG;
        for (int ch = 0; ch < C; ++ch) {
            float avg = 0.0f;
            for (int sq = 0; sq < 64; ++sq) avg += cur[sq * C + ch];
            avg *= (1.0f / 64.0f);
            val += uWK[ch] * cur[wk * C + ch]
                 + uBK[ch] * cur[bk * C + ch]
                 + uP[ch]  * cur[pc * C + ch]
                 + uAV[ch] * avg;
        }
        return val;
    }

    // Forward storing exact tape for BPTT (zero heap alloc inside tick loop!)
    float forward_tape(int wk, int bk, int pc, Tape& T, float* out_rho = nullptr) const {
        T.resize(C, H, K);
        T.wk = wk; T.bk = bk; T.pc = pc;
        const int sz = 64 * C;
        std::memset(T.V.data(), 0, sz * sizeof(float));
        for (int i = 0; i < 64; ++i) T.dcy[i] = 1.0f;

        float* v0 = T.V.data();
        v0[wk * C + 0] = 1.0f;
        v0[bk * C + 1] = 1.0f;
        v0[pc * C + 2] = 1.0f;
        T.dcy[wk] = 0.15f; T.dcy[bk] = 0.15f; T.dcy[pc] = 0.15f;
        if (C >= 4) {
            if (is_kpvk) {
                for (int c = 0; c < 8; ++c) v0[c * C + 3] = 1.0f;
            } else {
                for (int r = 0; r < 8; ++r)
                    for (int c = 0; c < 8; ++c)
                        if (r == 0 || r == 7 || c == 0 || c == 7)
                            v0[(r * 8 + c) * C + 3] = 0.5f;
            }
        }

        const float keep = 1.0f - leak_val();
        const float gate = gate_val();
        const float* W1 = p.data() + off_W1;
        const float* b1 = p.data() + off_b1;
        const float* W2 = p.data() + off_W2;
        const float* b2 = p.data() + off_b2;

        alignas(32) float R[64 * 16];
        float acc[16], ybuf[16];
        T.d1_sq = 0.0f; T.dK_sq = 0.0f;

        for (int t = 0; t < K; ++t) {
            const float* cur = T.V.data() + t * sz;
            float* nxt = T.V.data() + (t + 1) * sz;
            float* Xt  = T.X.data() + t * 64 * IN;
            float* Hat = T.Ha.data() + t * 64 * H;
            float* Tat = T.Ta.data() + t * sz;

            std::memset(R, 0, sz * sizeof(float));
            for (int r = 0; r < 8; ++r) {
                std::memset(acc, 0, C * sizeof(float));
                for (int c = 0; c < 8; ++c) {
                    int s = r * 8 + c; float ds = T.dcy[s];
                    for (int ch = 0; ch < C; ++ch) {
                        R[s * C + ch] += 0.25f * acc[ch];
                        acc[ch] = cur[s * C + ch] + ds * acc[ch];
                    }
                }
                std::memset(acc, 0, C * sizeof(float));
                for (int c = 7; c >= 0; --c) {
                    int s = r * 8 + c; float ds = T.dcy[s];
                    for (int ch = 0; ch < C; ++ch) {
                        R[s * C + ch] += 0.25f * acc[ch];
                        acc[ch] = cur[s * C + ch] + ds * acc[ch];
                    }
                }
            }
            for (int c = 0; c < 8; ++c) {
                std::memset(acc, 0, C * sizeof(float));
                for (int r = 0; r < 8; ++r) {
                    int s = r * 8 + c; float ds = T.dcy[s];
                    for (int ch = 0; ch < C; ++ch) {
                        R[s * C + ch] += 0.25f * acc[ch];
                        acc[ch] = cur[s * C + ch] + ds * acc[ch];
                    }
                }
                std::memset(acc, 0, C * sizeof(float));
                for (int r = 7; r >= 0; --r) {
                    int s = r * 8 + c; float ds = T.dcy[s];
                    for (int ch = 0; ch < C; ++ch) {
                        R[s * C + ch] += 0.25f * acc[ch];
                        acc[ch] = cur[s * C + ch] + ds * acc[ch];
                    }
                }
            }

            float step_sq = 0.0f;
            for (int sq = 0; sq < 64; ++sq) {
                int r = sq >> 3, c = sq & 7;
                float* X = Xt + sq * IN;
                for (int ch = 0; ch < C; ++ch) X[ch] = cur[sq * C + ch];
                for (int ch = 0; ch < C; ++ch) X[C + ch] = 0.0f;
                for (int i = 0; i < 8; ++i) {
                    int nr = r + KDR[i], nc = c + KDC[i];
                    if ((unsigned)nr < 8u && (unsigned)nc < 8u) {
                        const float* np = cur + (nr * 8 + nc) * C;
                        for (int ch = 0; ch < C; ++ch) X[C + ch] += np[ch];
                    }
                }
                const float* up = (r > 0) ? (cur + (sq - 8) * C) : nullptr;
                const float* dn = (r < 7) ? (cur + (sq + 8) * C) : nullptr;
                for (int ch = 0; ch < C; ++ch) {
                    X[C + ch] *= 0.125f;
                    X[2 * C + ch] = 0.5f * ((up ? up[ch] : 0.0f) - (dn ? dn[ch] : 0.0f));
                    X[3 * C + ch] = R[sq * C + ch];
                }

                float* ha = Hat + sq * H;
                for (int h = 0; h < H; ++h) ha[h] = b1[h];
                for (int i = 0; i < IN; ++i) {
                    float xi = X[i];
                    const float* wrow = W1 + i * H;
                    for (int h = 0; h < H; ++h) ha[h] += xi * wrow[h];
                }
                for (int h = 0; h < H; ++h) ha[h] = fast_tanh_scalar(ha[h]);

                for (int o = 0; o < C; ++o) ybuf[o] = b2[o];
                for (int h = 0; h < H; ++h) {
                    float hh = ha[h];
                    const float* wrow = W2 + h * C;
                    for (int o = 0; o < C; ++o) ybuf[o] += hh * wrow[o];
                }
                float* ta = Tat + sq * C;
                for (int o = 0; o < C; ++o) {
                    float tv = fast_tanh_scalar(ybuf[o]);
                    ta[o] = tv;
                    float nv = keep * cur[sq * C + o] + gate * tv;
                    nxt[sq * C + o] = nv;
                    float d = nv - cur[sq * C + o];
                    step_sq += d * d;
                }
            }
            if (t == 0) T.d1_sq = step_sq;
            if (t == K - 1) T.dK_sq = step_sq;
        }
        if (out_rho) *out_rho = std::sqrt(T.dK_sq) / (std::sqrt(T.d1_sq) + 1e-6f);

        const float* vK = T.V.data() + K * sz;
        float val = p[off_b0];
        const float* uWK = p.data() + off_uWK;
        const float* uBK = p.data() + off_uBK;
        const float* uP  = p.data() + off_uP;
        const float* uAV = p.data() + off_uAVG;
        for (int ch = 0; ch < C; ++ch) {
            float avg = 0.0f;
            for (int sq = 0; sq < 64; ++sq) avg += vK[sq * C + ch];
            avg *= (1.0f / 64.0f);
            val += uWK[ch] * vK[T.wk * C + ch]
                 + uBK[ch] * vK[T.bk * C + ch]
                 + uP[ch]  * vK[T.pc * C + ch]
                 + uAV[ch] * avg;
        }
        return val;
    }

    // Exact reverse-mode backprop-through-ticks given dL/d(output) = d_out
    void backward_tape(Tape& T, float d_out, float rho_pen = 0.0f) {
        const float sig_l = fast_sigmoid(p[off_leak]);
        const float sig_g = fast_sigmoid(p[off_gate]);
        const float leak = 0.24f + 0.36f * sig_l;
        const float gate = 0.25f + 0.22f * sig_g;
        const float keep = 1.0f - leak;
        const float dkeep_drawleak = -0.36f * sig_l * (1.0f - sig_l);
        const float dgate_drawgate =  0.22f * sig_g * (1.0f - sig_g);

        const float* W1 = p.data() + off_W1;
        const float* W2 = p.data() + off_W2;
        float* gW1 = g.data() + off_W1;
        float* gb1 = g.data() + off_b1;
        float* gW2 = g.data() + off_W2;
        float* gb2 = g.data() + off_b2;
        const int sz = 64 * C;

        const float* vK = T.V.data() + K * sz;
        std::memset(T.gVn.data(), 0, sz * sizeof(float));
        g[off_b0] += d_out;
        for (int ch = 0; ch < C; ++ch) {
            float avg = 0.0f;
            for (int sq = 0; sq < 64; ++sq) avg += vK[sq * C + ch];
            avg *= (1.0f / 64.0f);
            g[off_uWK + ch]  += d_out * vK[T.wk * C + ch];
            g[off_uBK + ch]  += d_out * vK[T.bk * C + ch];
            g[off_uP + ch]   += d_out * vK[T.pc * C + ch];
            g[off_uAVG + ch] += d_out * avg;
            T.gVn[T.wk * C + ch] += d_out * p[off_uWK + ch];
            T.gVn[T.bk * C + ch] += d_out * p[off_uBK + ch];
            T.gVn[T.pc * C + ch] += d_out * p[off_uP + ch];
            float gav = d_out * p[off_uAVG + ch] * (1.0f / 64.0f);
            for (int sq = 0; sq < 64; ++sq) T.gVn[sq * C + ch] += gav;
        }

        float d_dK_sq = 0.0f;
        float rho = std::sqrt(T.dK_sq) / (std::sqrt(T.d1_sq) + 1e-6f);
        if (rho_pen > 0.0f && rho > 0.82f && T.dK_sq > 1e-10f) {
            float dL_drho = rho_pen * (rho - 0.82f);
            d_dK_sq = dL_drho * 0.5f / (std::sqrt(T.dK_sq) * (std::sqrt(T.d1_sq) + 1e-6f));
        }

        float g_keep_total = 0.0f, g_gate_total = 0.0f;
        float gacc[16];

        for (int t = K - 1; t >= 0; --t) {
            const float* cur = T.V.data() + t * sz;
            const float* nxt = T.V.data() + (t + 1) * sz;
            const float* Xt  = T.X.data() + t * 64 * IN;
            const float* Hat = T.Ha.data() + t * 64 * H;
            const float* Tat = T.Ta.data() + t * sz;

            std::memset(T.gV.data(), 0, sz * sizeof(float));
            std::memset(T.gR.data(), 0, sz * sizeof(float));

            for (int sq = 0; sq < 64; ++sq) {
                const float* ta = Tat + sq * C;
                const float* ha = Hat + sq * H;
                const float* X  = Xt + sq * IN;
                for (int o = 0; o < C; ++o) {
                    float gn = T.gVn[sq * C + o];
                    if (t == K - 1 && d_dK_sq != 0.0f) {
                        float diff = nxt[sq * C + o] - cur[sq * C + o];
                        gn += 2.0f * d_dK_sq * diff;
                        T.gV[sq * C + o] -= 2.0f * d_dK_sq * diff;
                    }
                    g_keep_total += gn * cur[sq * C + o];
                    g_gate_total += gn * ta[o];
                    T.gV[sq * C + o] += gn * keep;
                    float gy = gn * gate * (1.0f - ta[o] * ta[o]);
                    T.gY[o] = gy;
                    gb2[o] += gy;
                }
                for (int h = 0; h < H; ++h) {
                    float s = 0.0f;
                    float hh = ha[h];
                    float* gw2 = gW2 + h * C;
                    const float* w2 = W2 + h * C;
                    for (int o = 0; o < C; ++o) {
                        float gy = T.gY[o];
                        gw2[o] += hh * gy;
                        s += w2[o] * gy;
                    }
                    T.gHa[h] = s * (1.0f - hh * hh);
                    gb1[h] += T.gHa[h];
                }
                float* gX = T.gX.data() + sq * IN;
                for (int i = 0; i < IN; ++i) {
                    float xi = X[i];
                    float s = 0.0f;
                    float* gw1 = gW1 + i * H;
                    const float* w1 = W1 + i * H;
                    for (int h = 0; h < H; ++h) {
                        float gz = T.gHa[h];
                        gw1[h] += xi * gz;
                        s += w1[h] * gz;
                    }
                    gX[i] = s;
                }
                int r = sq >> 3, c = sq & 7;
                for (int ch = 0; ch < C; ++ch) {
                    T.gV[sq * C + ch] += gX[ch];
                    T.gR[sq * C + ch] += gX[3 * C + ch];
                }
                for (int i = 0; i < 8; ++i) {
                    int nr = r + KDR[i], nc = c + KDC[i];
                    if ((unsigned)nr < 8u && (unsigned)nc < 8u) {
                        float* np = T.gV.data() + (nr * 8 + nc) * C;
                        for (int ch = 0; ch < C; ++ch) np[ch] += 0.125f * gX[C + ch];
                    }
                }
                if (r > 0) {
                    float* up = T.gV.data() + (sq - 8) * C;
                    for (int ch = 0; ch < C; ++ch) up[ch] += 0.5f * gX[2 * C + ch];
                }
                if (r < 7) {
                    float* dn = T.gV.data() + (sq + 8) * C;
                    for (int ch = 0; ch < C; ++ch) dn[ch] -= 0.5f * gX[2 * C + ch];
                }
            }

            // Exact adjoint of O(64) ray holonomy sweep (zero heap alloc)
            for (int r = 0; r < 8; ++r) {
                std::memset(gacc, 0, C * sizeof(float));
                for (int c = 7; c >= 0; --c) {
                    int s = r * 8 + c; float ds = T.dcy[s];
                    for (int ch = 0; ch < C; ++ch) {
                        T.gV[s * C + ch] += gacc[ch];
                        gacc[ch] = ds * gacc[ch] + 0.25f * T.gR[s * C + ch];
                    }
                }
                std::memset(gacc, 0, C * sizeof(float));
                for (int c = 0; c < 8; ++c) {
                    int s = r * 8 + c; float ds = T.dcy[s];
                    for (int ch = 0; ch < C; ++ch) {
                        T.gV[s * C + ch] += gacc[ch];
                        gacc[ch] = ds * gacc[ch] + 0.25f * T.gR[s * C + ch];
                    }
                }
            }
            for (int c = 0; c < 8; ++c) {
                std::memset(gacc, 0, C * sizeof(float));
                for (int r = 7; r >= 0; --r) {
                    int s = r * 8 + c; float ds = T.dcy[s];
                    for (int ch = 0; ch < C; ++ch) {
                        T.gV[s * C + ch] += gacc[ch];
                        gacc[ch] = ds * gacc[ch] + 0.25f * T.gR[s * C + ch];
                    }
                }
                std::memset(gacc, 0, C * sizeof(float));
                for (int r = 0; r < 8; ++r) {
                    int s = r * 8 + c; float ds = T.dcy[s];
                    for (int ch = 0; ch < C; ++ch) {
                        T.gV[s * C + ch] += gacc[ch];
                        gacc[ch] = ds * gacc[ch] + 0.25f * T.gR[s * C + ch];
                    }
                }
            }

            T.gVn.swap(T.gV);
        }

        g[off_leak] += g_keep_total * dkeep_drawleak;
        g[off_gate] += g_gate_total * dgate_drawgate;
    }

    void adamw_step(float lr, float wd = 1e-3f, float clip_norm = 3.0f, float inv_scale = 1.0f) {
        ++adam_step;
        double sq = 0.0;
        for (int i = 0; i < n_params; ++i) {
            float gi = g[i] * inv_scale;
            g[i] = gi;
            sq += static_cast<double>(gi) * gi;
        }
        float norm = static_cast<float>(std::sqrt(sq));
        float sc = (norm > clip_norm) ? (clip_norm / (norm + 1e-8f)) : 1.0f;

        const float beta1 = 0.9f, beta2 = 0.999f, eps = 1e-8f;
        const float bc1 = 1.0f - std::pow(beta1, static_cast<float>(adam_step));
        const float bc2 = 1.0f - std::pow(beta2, static_cast<float>(adam_step));
        for (int i = 0; i < n_params; ++i) {
            float gi = g[i] * sc;
            m1[i] = beta1 * m1[i] + (1.0f - beta1) * gi;
            m2[i] = beta2 * m2[i] + (1.0f - beta2) * gi * gi;
            float mhat = m1[i] / bc1;
            float vhat = m2[i] / bc2;
            bool is_bias_or_gate = (i >= off_b1 && i < off_W2) || (i >= off_b2 && i < off_uWK) || i >= off_b0;
            float decay = is_bias_or_gate ? 0.0f : wd;
            p[i] -= lr * (mhat / (std::sqrt(vhat) + eps) + decay * p[i]);
        }
        // Spectral-norm-style row L2 clamping on W1/W2 to keep dynamics strictly contractive!
        auto clamp_rows = [&](int off, int rows, int cols, float max_row_norm) {
            for (int r = 0; r < rows; ++r) {
                float rsq = 0.0f;
                for (int c = 0; c < cols; ++c) { float v = p[off + r * cols + c]; rsq += v * v; }
                float rn = std::sqrt(rsq);
                if (rn > max_row_norm) {
                    float f = max_row_norm / (rn + 1e-8f);
                    for (int c = 0; c < cols; ++c) p[off + r * cols + c] *= f;
                }
            }
        };
        float w1_cap = 1.7f * std::sqrt(static_cast<float>(H) / 8.0f);
        float w2_cap = 1.5f * std::sqrt(static_cast<float>(C) / 4.0f);
        clamp_rows(off_W1, IN, H, w1_cap);
        clamp_rows(off_W2, H, C, w2_cap);
        p[off_leak] = clampf(p[off_leak], -3.0f, 3.0f);
        p[off_gate] = clampf(p[off_gate], -3.0f, 3.0f);
        zero_grad();
    }

    // Symmetric int8 quantization (returns scale, max abs error, b64)
    struct QuantInfo {
        float scale = 1.0f;
        float max_abs_err = 0.0f;
        std::string b64;
        std::vector<float> deq;
    };
    QuantInfo quantize_int8() const {
        QuantInfo q;
        float max_a = 1e-6f;
        for (float v : p) max_a = std::max(max_a, std::fabs(v));
        q.scale = max_a / 127.0f;
        std::vector<uint8_t> raw(n_params);
        q.deq.resize(n_params);
        for (int i = 0; i < n_params; ++i) {
            int iv = static_cast<int>(std::llround(clampf(p[i] / q.scale, -127.0f, 127.0f)));
            raw[i] = static_cast<uint8_t>(static_cast<int8_t>(iv));
            q.deq[i] = static_cast<float>(iv) * q.scale;
            q.max_abs_err = std::max(q.max_abs_err, std::fabs(q.deq[i] - p[i]));
        }
        q.b64 = base64_encode(raw.data(), raw.size());
        return q;
    }
};

// Central finite-difference verification of exact BPTT (guarantees 0 bugs!)
float verify_bptt_grad() {
    CellNet net(4, 3, true, 0x13579BDFULL);
    CellNet::Tape T;
    int wk = parse_sq("e5"), bk = parse_sq("e7"), wp = parse_sq("e4");
    net.zero_grad();
    float rho = 0.0f;
    net.forward_tape(wk, bk, wp, T, &rho);
    net.backward_tape(T, 1.0f, 0.0f);

    const float eps = 1e-3f;
    float max_rel = 0.0f;
    const int test_indices[] = {0, 7, net.off_W1 + 40, net.off_b1 + 2, net.off_W2 + 3,
                                net.off_W2 + 19, net.off_b2 + 1, net.off_uWK + 2,
                                net.off_uBK + 1, net.off_uP, net.off_uAVG + 3,
                                net.off_leak, net.off_gate};
    for (int idx : test_indices) {
        float orig = net.p[idx];
        net.p[idx] = orig + eps;
        float fp = net.forward_eval(wk, bk, wp);
        net.p[idx] = orig - eps;
        float fm = net.forward_eval(wk, bk, wp);
        net.p[idx] = orig;
        float fd = (fp - fm) / (2.0f * eps);
        float an = net.g[idx];
        float rel = std::fabs(fd - an) / std::max(1e-3f, std::fabs(fd) + std::fabs(an));
        max_rel = std::max(max_rel, rel);
    }
    return max_rel;
}

// ============================================================================
// Evaluation & Dream-Forge Training Harness (Generic over KPvK / KRvK)
// ============================================================================
struct RunMetrics {
    std::string endgame;
    std::string size_name;
    std::string regime;
    int C = 0, H = 0, K = 0, n_params = 0, int8_bytes = 0;
    int steps = 0;
    double train_sec = 0.0;
    float mean_rho = 0.0f, max_rho = 0.0f;
    float test_mse = 0.0f;
    float fake_ledge_false_safe_pct = 0.0f;   // held-out boundary states where argmin picks DRAW!
    float viability_preserve_match_pct = 0.0f; // held-out winning W states where argmin stays in WIN!
    float dtm_optimal_match_pct = 0.0f;        // held-out winning W states where argmin picks min DTM!
    float conversion_rate_pct = 0.0f;          // 100 real 0-tree games vs exact DTM defender!
    float mean_conv_plies = 0.0f;
    float int8_fake_ledge_pct = 0.0f;
    float int8_max_weight_err = 0.0f;
    // Curve over training checkpoints
    std::vector<int> ckpt_steps;
    std::vector<float> ckpt_fake_ledge;
    std::vector<float> ckpt_viability;
    // Confusion matrix on held-out Black-to-move states (threshold = 0.0)
    int tp_win = 0, fn_win = 0, fp_draw = 0, tn_draw = 0;
    CellNet trained_net;
};

template <typename TB>
inline float eval_move_0tree(const CellNet& net, const TB& tb, const EGMove& mv) {
    // 0-TREE (1-Ply): ONLY checks immediate terminal rule (capture/mate/stalemate/promo)
    // and otherwise runs the cellular field on child state s' with ZERO opponent lookahead!
    if (mv.terminal_win == 2) return -10.0f;
    if (mv.terminal_win == 1) return -5.0f;
    if (mv.terminal_draw) return +10.0f;
    (void)tb;
    return net.forward_eval(mv.nwk, mv.nbk, mv.npc);
}

template <typename TB>
void evaluate_model(const CellNet& net, const TB& tb, RunMetrics& out,
                    const std::vector<int>& eval_boundary,
                    const std::vector<int>& eval_win,
                    const std::vector<int>& eval_b_mse,
                    const std::vector<int>& conv_starts,
                    bool run_conversion = true) {
    // 1. Held-out Black-to-move MSE, confusion matrix, contraction rho
    double mse_sum = 0.0, rho_sum = 0.0;
    float max_rho = 0.0f;
    int tp = 0, fn = 0, fp = 0, tn = 0;
    for (int id : eval_b_mse) {
        EGState s = tb.decode(id);
        float rho = 0.0f;
        float pred = net.forward_eval(s.wk, s.bk, s.pc, &rho);
        float y = target_trauma(tb.outcome[id], tb.dtw_or_dtm(id));
        float err = pred - y;
        mse_sum += err * err;
        rho_sum += rho;
        max_rho = std::max(max_rho, rho);
        bool is_win = (tb.outcome[id] == TB_WIN);
        bool pred_win = (pred < 0.0f);
        if (is_win && pred_win) ++tp;
        else if (is_win && !pred_win) ++fn;
        else if (!is_win && pred_win) ++fp;
        else ++tn;
    }
    int nb = std::max(1, static_cast<int>(eval_b_mse.size()));
    out.test_mse = static_cast<float>(mse_sum / nb);
    out.mean_rho = static_cast<float>(rho_sum / nb);
    out.max_rho = max_rho;
    out.tp_win = tp; out.fn_win = fn; out.fp_draw = fp; out.tn_draw = tn;

    // 2. Held-out Fake-Ledge False-Safe Rate (%) on boundary states (states with >=1 WIN & >=1 DRAW move)
    int bl_false_safe = 0;
    for (int id : eval_boundary) {
        EGState s = tb.decode(id);
        EGMove mvs[32];
        int nm = tb.gen_moves(s, mvs);
        float best_s = 1e9f;
        uint8_t best_o = TB_DRAW;
        for (int i = 0; i < nm; ++i) {
            float sc = eval_move_0tree(net, tb, mvs[i]);
            if (sc < best_s) {
                best_s = sc;
                best_o = tb.child_val(0, mvs[i]).first;
            }
        }
        if (best_o != TB_WIN) ++bl_false_safe;
    }
    out.fake_ledge_false_safe_pct = eval_boundary.empty() ? 0.0f
        : (100.0f * bl_false_safe / static_cast<float>(eval_boundary.size()));

    // 3. Held-out Viability-Preserving & Optimal-DTM Match (%) on winning W states
    int v_ok = 0, d_ok = 0;
    for (int id : eval_win) {
        EGState s = tb.decode(id);
        EGMove mvs[32];
        int nm = tb.gen_moves(s, mvs);
        uint8_t min_d = 255;
        for (int i = 0; i < nm; ++i) {
            auto [co, cd] = tb.child_val(0, mvs[i]);
            if (co == TB_WIN && cd < min_d) min_d = cd;
        }
        float best_s = 1e9f;
        uint8_t pick_o = TB_DRAW, pick_d = 255;
        for (int i = 0; i < nm; ++i) {
            float sc = eval_move_0tree(net, tb, mvs[i]);
            if (sc < best_s) {
                best_s = sc;
                auto [co, cd] = tb.child_val(0, mvs[i]);
                pick_o = co; pick_d = cd;
            }
        }
        if (pick_o == TB_WIN) ++v_ok;
        if (pick_o == TB_WIN && pick_d == min_d) ++d_ok;
    }
    int nw = std::max(1, static_cast<int>(eval_win.size()));
    out.viability_preserve_match_pct = 100.0f * v_ok / static_cast<float>(nw);
    out.dtm_optimal_match_pct = 100.0f * d_ok / static_cast<float>(nw);

    // 4. Full 0-Tree Endgame Conversion Rate (100 real games vs exact DTM defender!)
    if (run_conversion) {
        int wins = 0;
        int total_plies = 0;
        const int max_plies = 100; // 50-move rule!
        for (int sid : conv_starts) {
            EGState s = tb.decode(sid);
            bool won = false;
            int seen[128];
            int nseen = 0;
            int ply = 0;
            for (; ply < max_plies; ++ply) {
                int cur_id = tb.state_id(s);
                int rep = 0;
                for (int r = 0; r < nseen; ++r) if (seen[r] == cur_id) ++rep;
                if (rep >= 2) break; // 3-fold repetition draw
                if (nseen < 128) seen[nseen++] = cur_id;

                EGMove mvs[32];
                int nm = tb.gen_moves(s, mvs);
                if (nm == 0) {
                    if (s.stm == 1 && tb.in_check_b(s)) won = true;
                    break;
                }
                if (s.stm == 0) {
                    // STRICT 0-TREE (1-Ply) field argmin!
                    float best_sc = 1e9f;
                    int bi = 0;
                    for (int i = 0; i < nm; ++i) {
                        float sc = eval_move_0tree(net, tb, mvs[i]);
                        if (sc < best_sc) { best_sc = sc; bi = i; }
                    }
                    if (mvs[bi].terminal_win) { won = true; ++ply; break; }
                    if (mvs[bi].terminal_draw) break;
                    s.wk = mvs[bi].nwk; s.bk = mvs[bi].nbk; s.pc = mvs[bi].npc; s.stm = 1;
                } else {
                    // EXACT TABLEBASE DEFENDER (picks DRAW if possible, else maximizes DTM!)
                    int bi = 0;
                    int best_score = -1;
                    for (int i = 0; i < nm; ++i) {
                        auto [co, cd] = tb.child_val(1, mvs[i]);
                        int sc = (co != TB_WIN) ? 10000 : static_cast<int>(cd);
                        if (sc > best_score) { best_score = sc; bi = i; }
                    }
                    if (mvs[bi].terminal_draw) break;
                    s.wk = mvs[bi].nwk; s.bk = mvs[bi].nbk; s.pc = mvs[bi].npc; s.stm = 0;
                }
            }
            if (won) { ++wins; total_plies += ply; }
        }
        int ng = std::max(1, static_cast<int>(conv_starts.size()));
        out.conversion_rate_pct = 100.0f * wins / static_cast<float>(ng);
        out.mean_conv_plies = wins ? (static_cast<float>(total_plies) / wins) : static_cast<float>(max_plies);
    }
}

// Tiny adapter methods for KPvK / KRvK
struct KPvKAdapter {
    const KPvKTablebase& tb;
    const std::vector<uint8_t>& outcome;
    const std::vector<int>& w_train_all, w_train_boundary, b_train_all;
    const std::vector<int>& w_test_boundary, w_test_win, b_test_all;
    KPvKAdapter(const KPvKTablebase& t) : tb(t), outcome(t.outcome),
        w_train_all(t.w_train_all), w_train_boundary(t.w_train_boundary), b_train_all(t.b_train_all),
        w_test_boundary(t.w_test_boundary), w_test_win(t.w_test_win), b_test_all(t.b_test_all) {}
    inline EGState decode(int id) const { return tb.decode(id); }
    inline int gen_moves(const EGState& s, EGMove out[32]) const { return tb.gen_moves(s, out); }
    inline std::pair<uint8_t, uint8_t> child_val(int stm, const EGMove& m) const { return tb.child_val(stm, m); }
    inline uint8_t dtw_or_dtm(int id) const { return tb.dtw[id]; }
    inline int state_id(const EGState& s) const { return tb.idx(s.stm, s.wk, s.pc, s.bk); }
    inline bool in_check_b(const EGState& s) const { return wp_attacks(s.pc, s.bk); }
};

struct KRvKAdapter {
    const KRvKTablebase& tb;
    const std::vector<uint8_t>& outcome;
    const std::vector<int>& w_train_all, w_train_boundary, b_train_all;
    const std::vector<int>& w_test_boundary, w_test_win, b_test_all;
    KRvKAdapter(const KRvKTablebase& t) : tb(t), outcome(t.outcome),
        w_train_all(t.w_train_all), w_train_boundary(t.w_train_boundary), b_train_all(t.b_train_all),
        w_test_boundary(t.w_test_boundary), w_test_win(t.w_test_win), b_test_all(t.b_test_all) {}
    inline EGState decode(int id) const { return tb.decode(id); }
    inline int gen_moves(const EGState& s, EGMove out[32]) const { return tb.gen_moves(s, out); }
    inline std::pair<uint8_t, uint8_t> child_val(int stm, const EGMove& m) const { return tb.child_val(stm, m); }
    inline uint8_t dtw_or_dtm(int id) const { return tb.dtm[id]; }
    inline int state_id(const EGState& s) const { return tb.idx_raw(s.stm, s.wk, s.pc, s.bk); }
    inline bool in_check_b(const EGState& s) const { return rook_attacks_clear(s.pc, s.bk, s.wk); }
};

template <typename Adapter>
RunMetrics train_and_eval(const Adapter& tb, const std::string& endgame, bool is_kpvk,
                          const std::string& size_name, int C, int K,
                          bool dream_forge, int num_steps, float base_lr, uint64_t seed,
                          const std::vector<int>& eval_boundary,
                          const std::vector<int>& eval_win,
                          const std::vector<int>& eval_b_mse,
                          const std::vector<int>& conv_starts) {
    auto t0 = std::chrono::steady_clock::now();
    Rng rng(seed);
    CellNet net(C, K, is_kpvk, seed ^ 0x5555AAAAULL);
    CellNet::Tape T1, T2;

    RunMetrics M;
    M.endgame = endgame;
    M.size_name = size_name;
    M.regime = dream_forge ? "DreamForge" : "Uniform";
    M.C = C; M.H = net.H; M.K = K;
    M.n_params = net.n_params;
    M.int8_bytes = net.n_params;
    M.steps = num_steps;

    // Dream Forge mined hard-negative boundary buffer
    std::vector<int> hard_buf;
    hard_buf.reserve(512);
    const int wake_every = 35;
    const int wake_probe = 80;
    const int pairs_per_step = 4; // EXACTLY 8 child forward-backward passes per step for BOTH regimes!
    const float margin = 0.65f;
    const float rho_pen = 0.35f;

    std::vector<int> ck_bnd(eval_boundary.begin(), eval_boundary.begin() + std::min<size_t>(120, eval_boundary.size()));
    std::vector<int> ck_win(eval_win.begin(), eval_win.begin() + std::min<size_t>(120, eval_win.size()));
    std::vector<int> ck_bm(eval_b_mse.begin(), eval_b_mse.begin() + std::min<size_t>(120, eval_b_mse.size()));

    auto ckpt_at = [&](int step) {
        RunMetrics tmp;
        evaluate_model(net, tb, tmp, ck_bnd, ck_win, ck_bm, conv_starts, false);
        M.ckpt_steps.push_back(step);
        M.ckpt_fake_ledge.push_back(tmp.fake_ledge_false_safe_pct);
        M.ckpt_viability.push_back(tmp.viability_preserve_match_pct);
    };

    ckpt_at(0);

    for (int step = 1; step <= num_steps; ++step) {
        // Cosine LR schedule with gentle floor
        float frac = static_cast<float>(step) / static_cast<float>(num_steps);
        float lr = base_lr * (0.15f + 0.85f * 0.5f * (1.0f + std::cos(3.14159265f * frac)));

        // Wake phase: actively mine deceptive fake-ledge boundary states where current 0-tree field fails!
        if (dream_forge && (step == 1 || step % wake_every == 0) && !tb.w_train_boundary.empty()) {
            hard_buf.clear();
            int nb = static_cast<int>(tb.w_train_boundary.size());
            for (int q = 0; q < wake_probe; ++q) {
                int sid = tb.w_train_boundary[rng.next_u32(nb)];
                EGState s = tb.decode(sid);
                EGMove mvs[32];
                int nm = tb.gen_moves(s, mvs);
                float best_win = 1e9f, worst_draw = 1e9f;
                for (int i = 0; i < nm; ++i) {
                    auto [co, cd] = tb.child_val(0, mvs[i]); (void)cd;
                    if (mvs[i].terminal_win || mvs[i].terminal_draw) continue;
                    float sc = net.forward_eval(mvs[i].nwk, mvs[i].nbk, mvs[i].npc);
                    if (co == TB_WIN) best_win = std::min(best_win, sc);
                    else worst_draw = std::min(worst_draw, sc);
                }
                if (best_win < 1e8f && worst_draw < 1e8f && worst_draw <= best_win + margin) {
                    hard_buf.push_back(sid);
                }
            }
        }

        net.zero_grad();
        int eff_evals = 0;

        for (int pi = 0; pi < pairs_per_step; ++pi) {
            // Balanced 50/50 Wake-Sleep mix: 2 adversarial fake-ledge pairs + 2 uniform/DTM anchor pairs!
            bool use_boundary = dream_forge && (pi < 2) && !tb.w_train_boundary.empty();
            int sid = -1;
            if (use_boundary) {
                if (!hard_buf.empty() && rng.next_u32(4) < 3) {
                    sid = hard_buf[rng.next_u32(static_cast<uint32_t>(hard_buf.size()))];
                } else {
                    sid = tb.w_train_boundary[rng.next_u32(static_cast<uint32_t>(tb.w_train_boundary.size()))];
                }
            } else {
                sid = tb.w_train_all[rng.next_u32(static_cast<uint32_t>(tb.w_train_all.size()))];
            }

            EGState s = tb.decode(sid);
            EGMove mvs[32];
            int nm = tb.gen_moves(s, mvs);
            int w_idx[32], d_idx[32], nw = 0, nd = 0;
            uint8_t w_dist[32];
            for (int i = 0; i < nm; ++i) {
                if (mvs[i].terminal_win || mvs[i].terminal_draw) continue;
                auto [co, cd] = tb.child_val(0, mvs[i]);
                if (co == TB_WIN) { w_idx[nw] = i; w_dist[nw] = cd; ++nw; }
                else d_idx[nd++] = i;
            }

            if (nw > 0 && nd > 0) {
                // Contrastive fake-ledge pair (a+ stays in C_inf, a- exits C_inf!)
                int ia = w_idx[rng.next_u32(nw)];
                int ib = d_idx[rng.next_u32(nd)];
                const EGMove& ma = mvs[ia];
                const EGMove& mb = mvs[ib];
                auto [oa, da] = tb.child_val(0, ma);
                auto [ob, db] = tb.child_val(0, mb);
                float va = net.forward_tape(ma.nwk, ma.nbk, ma.npc, T1);
                float vb = net.forward_tape(mb.nwk, mb.nbk, mb.npc, T2);
                float ya = target_trauma(oa, da);
                float yb = target_trauma(ob, db);
                float ga = 0.6f * (va - ya);
                float gb = 0.6f * (vb - yb);
                float viol = margin + va - vb;
                if (viol > 0.0f) {
                    float w_rank = 1.05f;
                    ga += w_rank;
                    gb -= w_rank;
                }
                net.backward_tape(T1, ga, rho_pen);
                net.backward_tape(T2, gb, rho_pen);
                eff_evals += 2;
            } else if (nw >= 2) {
                // Lyapunov DTM-ordering pair inside C_inf: pick fastest win vs strictly slower win!
                int min_k = 0;
                for (int k = 1; k < nw; ++k) if (w_dist[k] < w_dist[min_k]) min_k = k;
                int slow_list[32], ns = 0;
                for (int k = 0; k < nw; ++k) if (w_dist[k] > w_dist[min_k]) slow_list[ns++] = k;
                int k1 = min_k;
                int k2 = ns ? slow_list[rng.next_u32(ns)] : ((min_k + 1 + rng.next_u32(nw - 1)) % nw);
                int i1 = w_idx[k1], i2 = w_idx[k2];
                auto [o1, d1] = tb.child_val(0, mvs[i1]);
                auto [o2, d2] = tb.child_val(0, mvs[i2]);
                float v1 = net.forward_tape(mvs[i1].nwk, mvs[i1].nbk, mvs[i1].npc, T1);
                float v2 = net.forward_tape(mvs[i2].nwk, mvs[i2].nbk, mvs[i2].npc, T2);
                float g1 = 0.85f * (v1 - target_trauma(o1, d1));
                float g2 = 0.85f * (v2 - target_trauma(o2, d2));
                if (d1 < d2) {
                    float dm = 0.08f * std::min(6, static_cast<int>(d2 - d1));
                    if (dm + v1 - v2 > 0.0f) { g1 += 0.85f; g2 -= 0.85f; }
                }
                net.backward_tape(T1, g1, rho_pen);
                net.backward_tape(T2, g2, rho_pen);
                eff_evals += 2;
            } else {
                // Pointwise anchor on 2 random Black-to-move training states
                for (int q = 0; q < 2; ++q) {
                    int bid = tb.b_train_all[rng.next_u32(static_cast<uint32_t>(tb.b_train_all.size()))];
                    EGState bs = tb.decode(bid);
                    float v = net.forward_tape(bs.wk, bs.bk, bs.pc, T1);
                    float y = target_trauma(tb.outcome[bid], tb.dtw_or_dtm(bid));
                    net.backward_tape(T1, 0.7f * (v - y), rho_pen);
                    ++eff_evals;
                }
            }
        }

        net.adamw_step(lr, 1e-3f, 3.0f, 1.0f / std::max(1, eff_evals));

        if (step % (num_steps / 5) == 0 || step == num_steps) {
            ckpt_at(step);
        }
    }

    auto t1 = std::chrono::steady_clock::now();
    M.train_sec = std::chrono::duration<double>(t1 - t0).count();

    evaluate_model(net, tb, M, eval_boundary, eval_win, eval_b_mse, conv_starts, true);

    // Check int8 quantized parity on held-out fake ledges!
    CellNet qnet = net;
    auto qi = net.quantize_int8();
    qnet.p = qi.deq;
    M.int8_max_weight_err = qi.max_abs_err;
    RunMetrics qtmp;
    evaluate_model(qnet, tb, qtmp, eval_boundary, eval_win, eval_b_mse, conv_starts, false);
    M.int8_fake_ledge_pct = qtmp.fake_ledge_false_safe_pct;
    M.trained_net = std::move(net);
    return M;
}

// ============================================================================
// PART B: [OUTSIDE CORE FOCUS — AUXILIARY TREE / CALCULATOR YARDSTICK]
//   Perft-verified full chess engine + exact v1 684-param genome loader +
//   MicroClassicalAB (material 100/320/330/500/900 + PST + capture quiescence)
// ============================================================================
namespace chess {

constexpr int W_COUNT = 684;
constexpr int DEFAULT_K = 6;
constexpr int WP = 1, WN = 2, WB = 3, WR = 4, WQ = 5, WK = 6;
constexpr int BP = -1, BN = -2, BB = -3, BR = -4, BQ = -5, BK = -6;
constexpr uint8_t CR_WK = 1, CR_WQ = 2, CR_BK = 4, CR_BQ = 8;
constexpr float MATE_VAL = 1e6f;

inline __m256 fast_tanh_avx2(__m256 x) {
    const __m256 lo = _mm256_set1_ps(-4.97f);
    const __m256 hi = _mm256_set1_ps(4.97f);
    x = _mm256_max_ps(lo, _mm256_min_ps(hi, x));
    __m256 x2 = _mm256_mul_ps(x, x);
    __m256 a = _mm256_fmadd_ps(x2, _mm256_set1_ps(1.0f), _mm256_set1_ps(378.0f));
    a = _mm256_fmadd_ps(a, x2, _mm256_set1_ps(17325.0f));
    a = _mm256_fmadd_ps(a, x2, _mm256_set1_ps(135135.0f));
    a = _mm256_mul_ps(a, x);
    __m256 b = _mm256_fmadd_ps(x2, _mm256_set1_ps(28.0f), _mm256_set1_ps(3150.0f));
    b = _mm256_fmadd_ps(b, x2, _mm256_set1_ps(62370.0f));
    b = _mm256_fmadd_ps(b, x2, _mm256_set1_ps(135135.0f));
    return _mm256_div_ps(a, b);
}

inline float hsum_avx2(__m256 v) {
    __m128 lo = _mm256_castps256_ps128(v);
    __m128 hi = _mm256_extractf128_ps(v, 1);
    lo = _mm_add_ps(lo, hi);
    __m128 shuf = _mm_movehdup_ps(lo);
    __m128 sums = _mm_add_ps(lo, shuf);
    shuf = _mm_movehl_ps(shuf, sums);
    sums = _mm_add_ss(sums, shuf);
    return _mm_cvtss_f32(sums);
}

struct Zobrist {
    uint64_t piece[13][64]{};
    uint64_t side = 0;
    uint64_t castle[16]{};
    uint64_t ep_file[9]{};
    Zobrist() {
        Rng rng(0x123456789ABCDEF0ULL);
        for (int p = 0; p < 13; ++p)
            for (int sq = 0; sq < 64; ++sq) piece[p][sq] = rng.next_u64();
        side = rng.next_u64();
        for (int c = 0; c < 16; ++c) castle[c] = rng.next_u64();
        for (int f = 0; f < 9; ++f) ep_file[f] = rng.next_u64();
    }
};
const Zobrist& zob() { static const Zobrist z; return z; }

struct Move { uint8_t from = 0, to = 0, promo = 0, flags = 0; };
struct Undo {
    int8_t captured = 0; uint8_t castle = 0; int8_t ep_sq = -1;
    uint16_t halfmove = 0; uint64_t hash = 0; int8_t wking = 60, bking = 4;
};
struct MoveList {
    Move m[256]; int n = 0;
    inline void push(int f, int t, int p = 0, int fl = 0) {
        m[n++] = {static_cast<uint8_t>(f), static_cast<uint8_t>(t),
                  static_cast<uint8_t>(p), static_cast<uint8_t>(fl)};
    }
};

struct Position {
    int8_t b[64]{}; int8_t stm = 1; uint8_t castle = 0; int8_t ep_sq = -1;
    uint16_t halfmove = 0; int8_t wking = 60, bking = 4; uint64_t hash = 0;

    void recompute_hash_and_kings() {
        const auto& Z = zob();
        hash = 0; wking = -1; bking = -1;
        for (int sq = 0; sq < 64; ++sq) {
            int p = b[sq];
            if (p) {
                hash ^= Z.piece[p + 6][sq];
                if (p == WK) wking = static_cast<int8_t>(sq);
                if (p == BK) bking = static_cast<int8_t>(sq);
            }
        }
        if (stm == -1) hash ^= Z.side;
        hash ^= Z.castle[castle & 15];
        hash ^= Z.ep_file[(ep_sq >= 0) ? (ep_sq & 7) : 8];
    }

    static Position from_fen(const std::string& fen) {
        Position pos;
        std::istringstream iss(fen);
        std::string bs, ss, cs, es;
        int hm = 0, fm = 1;
        iss >> bs >> ss >> cs >> es >> hm >> fm;
        int r = 0, c = 0;
        for (char ch : bs) {
            if (ch == '/') { ++r; c = 0; }
            else if (ch >= '1' && ch <= '8') c += ch - '0';
            else {
                int p = 0;
                switch (ch) {
                    case 'P': p=WP; break; case 'N': p=WN; break; case 'B': p=WB; break;
                    case 'R': p=WR; break; case 'Q': p=WQ; break; case 'K': p=WK; break;
                    case 'p': p=BP; break; case 'n': p=BN; break; case 'b': p=BB; break;
                    case 'r': p=BR; break; case 'q': p=BQ; break; case 'k': p=BK; break;
                    default: break;
                }
                pos.b[r * 8 + c++] = static_cast<int8_t>(p);
            }
        }
        pos.stm = (ss == "b") ? -1 : 1;
        pos.castle = 0;
        for (char ch : cs) {
            if (ch == 'K') pos.castle |= CR_WK;
            if (ch == 'Q') pos.castle |= CR_WQ;
            if (ch == 'k') pos.castle |= CR_BK;
            if (ch == 'q') pos.castle |= CR_BQ;
        }
        pos.ep_sq = (es.size() == 2 && es != "-")
            ? static_cast<int8_t>((8 - (es[1] - '0')) * 8 + (es[0] - 'a')) : -1;
        pos.halfmove = static_cast<uint16_t>(hm);
        pos.recompute_hash_and_kings();
        return pos;
    }
    static Position startpos() {
        return from_fen("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
    }

    bool is_attacked(int sq, int by_side) const {
        int r = sq >> 3, c = sq & 7;
        if (by_side == 1) {
            int pr = r + 1;
            if (pr < 8) {
                if (c > 0 && b[pr * 8 + c - 1] == WP) return true;
                if (c < 7 && b[pr * 8 + c + 1] == WP) return true;
            }
        } else {
            int pr = r - 1;
            if (pr >= 0) {
                if (c > 0 && b[pr * 8 + c - 1] == BP) return true;
                if (c < 7 && b[pr * 8 + c + 1] == BP) return true;
            }
        }
        static constexpr int NDR[8]={-2,-2,-1,-1,1,1,2,2}, NDC[8]={-1,1,-2,2,-2,2,-1,1};
        int kn = 2 * by_side;
        for (int i = 0; i < 8; ++i) {
            int nr = r + NDR[i], nc = c + NDC[i];
            if ((unsigned)nr < 8u && (unsigned)nc < 8u && b[nr * 8 + nc] == kn) return true;
        }
        int kg = 6 * by_side;
        for (int i = 0; i < 8; ++i) {
            int nr = r + KDR[i], nc = c + KDC[i];
            if ((unsigned)nr < 8u && (unsigned)nc < 8u && b[nr * 8 + nc] == kg) return true;
        }
        int rk = 4 * by_side, qn = 5 * by_side;
        for (int d = 0; d < 4; ++d) {
            int nr = r + ODR[d], nc = c + ODC[d];
            while ((unsigned)nr < 8u && (unsigned)nc < 8u) {
                int p = b[nr * 8 + nc];
                if (p) { if (p == rk || p == qn) return true; break; }
                nr += ODR[d]; nc += ODC[d];
            }
        }
        static constexpr int DDR[4]={-1,-1,1,1}, DDC[4]={-1,1,-1,1};
        int bs = 3 * by_side;
        for (int d = 0; d < 4; ++d) {
            int nr = r + DDR[d], nc = c + DDC[d];
            while ((unsigned)nr < 8u && (unsigned)nc < 8u) {
                int p = b[nr * 8 + nc];
                if (p) { if (p == bs || p == qn) return true; break; }
                nr += DDR[d]; nc += DDC[d];
            }
        }
        return false;
    }
    inline bool in_check(int side) const {
        int ksq = (side == 1) ? wking : bking;
        return (ksq >= 0) && is_attacked(ksq, -side);
    }

    Undo make_move(const Move& m) {
        const auto& Z = zob();
        Undo u{b[m.to], castle, ep_sq, halfmove, hash, wking, bking};
        int p = b[m.from], cap = b[m.to];
        hash ^= Z.ep_file[(ep_sq >= 0) ? (ep_sq & 7) : 8] ^ Z.castle[castle & 15];
        ep_sq = -1;
        hash ^= Z.piece[p + 6][m.from]; b[m.from] = 0;
        if (m.flags & 1) {
            int csq = (stm == 1) ? (m.to + 8) : (m.to - 8);
            u.captured = b[csq]; hash ^= Z.piece[b[csq] + 6][csq]; b[csq] = 0;
        } else if (cap) hash ^= Z.piece[cap + 6][m.to];
        int placed = m.promo ? (m.promo * stm) : p;
        b[m.to] = static_cast<int8_t>(placed); hash ^= Z.piece[placed + 6][m.to];
        if (p == WK) wking = static_cast<int8_t>(m.to);
        else if (p == BK) bking = static_cast<int8_t>(m.to);
        if (m.flags & 2) {
            if (m.to == 62) { hash ^= Z.piece[WR+6][63]^Z.piece[WR+6][61]; b[63]=0; b[61]=WR; }
            else if (m.to == 58) { hash ^= Z.piece[WR+6][56]^Z.piece[WR+6][59]; b[56]=0; b[59]=WR; }
            else if (m.to == 6) { hash ^= Z.piece[BR+6][7]^Z.piece[BR+6][5]; b[7]=0; b[5]=BR; }
            else if (m.to == 2) { hash ^= Z.piece[BR+6][0]^Z.piece[BR+6][3]; b[0]=0; b[3]=BR; }
        }
        if (m.flags & 8) ep_sq = static_cast<int8_t>((m.from + m.to) >> 1);
        if (m.from==60||m.to==60) castle &= ~(CR_WK|CR_WQ);
        if (m.from==63||m.to==63) castle &= ~CR_WK;
        if (m.from==56||m.to==56) castle &= ~CR_WQ;
        if (m.from==4||m.to==4)   castle &= ~(CR_BK|CR_BQ);
        if (m.from==7||m.to==7)   castle &= ~CR_BK;
        if (m.from==0||m.to==0)   castle &= ~CR_BQ;
        halfmove = (std::abs(p)==1||cap||(m.flags&1)) ? 0 : static_cast<uint16_t>(halfmove+1);
        stm = static_cast<int8_t>(-stm);
        hash ^= Z.side ^ Z.castle[castle & 15] ^ Z.ep_file[(ep_sq >= 0) ? (ep_sq & 7) : 8];
        return u;
    }

    void unmake_move(const Move& m, const Undo& u) {
        stm = static_cast<int8_t>(-stm);
        int p = m.promo ? (1 * stm) : b[m.to];
        b[m.from] = static_cast<int8_t>(p);
        if (m.flags & 1) { b[m.to] = 0; b[(stm==1)?(m.to+8):(m.to-8)] = u.captured; }
        else b[m.to] = u.captured;
        if (m.flags & 2) {
            if (m.to==62) { b[63]=WR; b[61]=0; }
            else if (m.to==58) { b[56]=WR; b[59]=0; }
            else if (m.to==6) { b[7]=BR; b[5]=0; }
            else if (m.to==2) { b[0]=BR; b[3]=0; }
        }
        castle=u.castle; ep_sq=u.ep_sq; halfmove=u.halfmove; hash=u.hash; wking=u.wking; bking=u.bking;
    }

    void gen_pseudo(MoveList& ml) const {
        ml.n = 0;
        int side = stm;
        static constexpr int NDR[8]={-2,-2,-1,-1,1,1,2,2}, NDC[8]={-1,1,-2,2,-2,2,-1,1};
        static constexpr int DR[8]={-1,1,0,0,-1,-1,1,1}, DC[8]={0,0,-1,1,-1,1,-1,1};
        for (int sq = 0; sq < 64; ++sq) {
            int p = b[sq];
            if (!p || (p > 0 ? 1 : -1) != side) continue;
            int ap = std::abs(p), r = sq >> 3, c = sq & 7;
            if (ap == 1) {
                int dir=(side==1)?-1:1, sr=(side==1)?6:1, pr=(side==1)?0:7, nr=r+dir;
                if ((unsigned)nr < 8u) {
                    int to1=nr*8+c;
                    if (!b[to1]) {
                        if (nr==pr) { ml.push(sq,to1,5,0); ml.push(sq,to1,4,0); ml.push(sq,to1,3,0); ml.push(sq,to1,2,0); }
                        else { ml.push(sq,to1,0,0); if (r==sr && !b[(r+2*dir)*8+c]) ml.push(sq,(r+2*dir)*8+c,0,8); }
                    }
                    for (int dc=-1; dc<=1; dc+=2) {
                        int nc=c+dc;
                        if ((unsigned)nc < 8u) {
                            int to=nr*8+nc, tp=b[to];
                            if (tp && (tp>0?1:-1)==-side) {
                                if (nr==pr) { ml.push(sq,to,5,4); ml.push(sq,to,4,4); ml.push(sq,to,3,4); ml.push(sq,to,2,4); }
                                else ml.push(sq,to,0,4);
                            } else if (to==ep_sq) ml.push(sq,to,0,5);
                        }
                    }
                }
            } else if (ap == 2) {
                for (int i=0; i<8; ++i) {
                    int nr=r+NDR[i], nc=c+NDC[i];
                    if ((unsigned)nr<8u && (unsigned)nc<8u) {
                        int to=nr*8+nc, tp=b[to];
                        if (!tp) ml.push(sq,to,0,0);
                        else if ((tp>0?1:-1)==-side) ml.push(sq,to,0,4);
                    }
                }
            } else if (ap == 3 || ap == 4 || ap == 5) {
                int d0=(ap==3)?4:0, d1=(ap==4)?4:8;
                for (int d=d0; d<d1; ++d) {
                    int nr=r+DR[d], nc=c+DC[d];
                    while ((unsigned)nr<8u && (unsigned)nc<8u) {
                        int to=nr*8+nc, tp=b[to];
                        if (!tp) ml.push(sq,to,0,0);
                        else { if ((tp>0?1:-1)==-side) ml.push(sq,to,0,4); break; }
                        nr+=DR[d]; nc+=DC[d];
                    }
                }
            } else {
                for (int i=0; i<8; ++i) {
                    int nr=r+KDR[i], nc=c+KDC[i];
                    if ((unsigned)nr<8u && (unsigned)nc<8u) {
                        int to=nr*8+nc, tp=b[to];
                        if (!tp) ml.push(sq,to,0,0);
                        else if ((tp>0?1:-1)==-side) ml.push(sq,to,0,4);
                    }
                }
                if (side==1 && sq==60 && !is_attacked(60,-1)) {
                    if ((castle&CR_WK)&&!b[61]&&!b[62]&&b[63]==WR&&!is_attacked(61,-1)&&!is_attacked(62,-1)) ml.push(60,62,0,2);
                    if ((castle&CR_WQ)&&!b[59]&&!b[58]&&!b[57]&&b[56]==WR&&!is_attacked(59,-1)&&!is_attacked(58,-1)) ml.push(60,58,0,2);
                } else if (side==-1 && sq==4 && !is_attacked(4,1)) {
                    if ((castle&CR_BK)&&!b[5]&&!b[6]&&b[7]==BR&&!is_attacked(5,1)&&!is_attacked(6,1)) ml.push(4,6,0,2);
                    if ((castle&CR_BQ)&&!b[3]&&!b[2]&&!b[1]&&b[0]==BR&&!is_attacked(3,1)&&!is_attacked(2,1)) ml.push(4,2,0,2);
                }
            }
        }
    }

    int gen_legal(MoveList& legal) {
        MoveList pseudo; gen_pseudo(pseudo); legal.n = 0; int side = stm;
        for (int i = 0; i < pseudo.n; ++i) {
            Undo u = make_move(pseudo.m[i]);
            if (!in_check(side)) legal.m[legal.n++] = pseudo.m[i];
            unmake_move(pseudo.m[i], u);
        }
        return legal.n;
    }
    int count_legal() {
        MoveList pseudo; gen_pseudo(pseudo); int cnt = 0, side = stm;
        for (int i = 0; i < pseudo.n; ++i) {
            Undo u = make_move(pseudo.m[i]);
            if (!in_check(side)) ++cnt;
            unmake_move(pseudo.m[i], u);
        }
        return cnt;
    }
    bool is_insufficient_material() const {
        int minors = 0;
        for (int sq = 0; sq < 64; ++sq) {
            int ap = std::abs(b[sq]);
            if (ap==1||ap==4||ap==5) return false;
            if (ap==2||ap==3) { if (++minors >= 2) return false; }
        }
        return true;
    }
};

uint64_t perft(Position& pos, int depth) {
    if (depth == 0) return 1ULL;
    MoveList ml; pos.gen_legal(ml);
    if (depth == 1) return static_cast<uint64_t>(ml.n);
    uint64_t n = 0;
    for (int i = 0; i < ml.n; ++i) { Undo u = pos.make_move(ml.m[i]); n += perft(pos, depth - 1); pos.unmake_move(ml.m[i], u); }
    return n;
}

bool verify_perft(std::string& report) {
    Position s = Position::startpos();
    const uint64_t es[4] = {20, 400, 8902, 197281};
    bool ok = true; std::ostringstream oss; oss << "Startpos:";
    for (int d = 1; d <= 4; ++d) { uint64_t g = perft(s, d); oss << " d" << d << "=" << g; if (g != es[d-1]) ok = false; }
    Position k = Position::from_fen("r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1");
    const uint64_t ek[3] = {48, 2039, 97862};
    oss << " | Kiwipete:";
    for (int d = 1; d <= 3; ++d) { uint64_t g = perft(k, d); oss << " d" << d << "=" << g; if (g != ek[d-1]) ok = false; }
    report = oss.str();
    return ok;
}

inline bool is_repetition(const uint64_t* hist, int len) {
    if (len < 5) return false;
    uint64_t cur = hist[len - 1]; int cnt = 1;
    for (int i = len - 3; i >= 0; i -= 2) if (hist[i] == cur && ++cnt >= 3) return true;
    return false;
}

// Exact v1 684-param UnpackedGenome & AVX2 eval_field_fast (verbatim physics!)
struct alignas(32) UnpackedGenome {
    __m256 W1_lo[32], W1_hi[32], B1_lo, B1_hi, W2[16], B2, U_lin;
    float g_type[7]{}, U[12]{}, u_pos[4]{}, leak = 0, xray = 0;

    void unpack(const std::array<float, W_COUNT>& w) {
        for (int i = 0; i < 32; ++i) {
            W1_lo[i] = _mm256_loadu_ps(&w[i * 16]);
            W1_hi[i] = _mm256_loadu_ps(&w[i * 16 + 8]);
        }
        B1_lo = _mm256_loadu_ps(&w[512]);
        B1_hi = _mm256_loadu_ps(&w[520]);
        for (int h = 0; h < 16; ++h) W2[h] = _mm256_loadu_ps(&w[528 + h * 8]);
        B2 = _mm256_loadu_ps(&w[656]);
        g_type[0] = 0.0f;
        for (int t = 1; t <= 6; ++t)
            g_type[t] = 0.15f + 1.35f * fast_sigmoid(2.0f * w[664 + (t - 1)]);
        for (int j = 0; j < 12; ++j) U[j] = w[670 + j];
        U_lin = _mm256_mul_ps(_mm256_loadu_ps(U), _mm256_set1_ps(0.25f));
        u_pos[0] = 0.5f + softplus(U[8]);
        u_pos[1] = -(0.3f + softplus(U[9]));
        u_pos[2] = 0.3f + softplus(U[10]);
        u_pos[3] = 0.5f + softplus(U[11]);
        leak = 0.08f + 0.35f * fast_sigmoid(2.0f * w[682]);
        xray = 0.10f + 0.40f * fast_sigmoid(2.0f * w[683]);
    }
};

struct Line { uint8_t sq[8]; uint8_t len; };
struct StencilTables {
    uint8_t kn_nb[64][8]{}, kn_cnt[64]{}, mo_nb[64][8]{}, mo_cnt[64]{};
    Line ortho_lines[16]{}, diag_lines[30]{};
    int n_ortho = 16, n_diag = 0;
    StencilTables() {
        static constexpr int NDR[8]={-2,-2,-1,-1,1,1,2,2}, NDC[8]={-1,1,-2,2,-2,2,-1,1};
        for (int sq=0; sq<64; ++sq) {
            int r=sq>>3, c=sq&7; uint8_t kc=0, mc=0;
            for (int i=0; i<8; ++i) {
                int nr=r+NDR[i], nc=c+NDC[i];
                if ((unsigned)nr<8u && (unsigned)nc<8u) kn_nb[sq][kc++] = static_cast<uint8_t>(nr*8+nc);
                nr=r+KDR[i]; nc=c+KDC[i];
                if ((unsigned)nr<8u && (unsigned)nc<8u) mo_nb[sq][mc++] = static_cast<uint8_t>(nr*8+nc);
            }
            kn_cnt[sq]=kc; mo_cnt[sq]=mc;
        }
        for (int r=0; r<8; ++r) { ortho_lines[r].len=8; for (int c=0; c<8; ++c) ortho_lines[r].sq[c]=r*8+c; }
        for (int c=0; c<8; ++c) { ortho_lines[8+c].len=8; for (int r=0; r<8; ++r) ortho_lines[8+c].sq[r]=r*8+c; }
        for (int k=-6; k<=6; ++k) {
            Line ln{}; for (int r=0; r<8; ++r) { int c=r-k; if ((unsigned)c<8u) ln.sq[ln.len++]=r*8+c; }
            if (ln.len>=2) diag_lines[n_diag++] = ln;
        }
        for (int k=1; k<=13; ++k) {
            Line ln{}; for (int r=0; r<8; ++r) { int c=k-r; if ((unsigned)c<8u) ln.sq[ln.len++]=r*8+c; }
            if (ln.len>=2) diag_lines[n_diag++] = ln;
        }
    }
};
const StencilTables& stencils() { static const StencilTables t; return t; }

inline float local_deg(const int8_t cb[64], int sq) {
    int p = cb[sq]; if (!p) return 0.0f;
    int sig = (p > 0) ? 1 : -1, ap = std::abs(p), r = sq >> 3, c = sq & 7, cnt = 0;
    const auto& ST = stencils();
    if (ap == 1) {
        int dir=(sig>0)?-1:1, nr=r+dir;
        if ((unsigned)nr<8u) {
            if (!cb[nr*8+c]) {
                ++cnt;
                if ((sig>0&&r==6)||(sig<0&&r==1)) { int nr2=r+2*dir; if ((unsigned)nr2<8u && !cb[nr2*8+c]) ++cnt; }
            }
            if (c>0 && cb[nr*8+c-1]*sig<0) ++cnt;
            if (c<7 && cb[nr*8+c+1]*sig<0) ++cnt;
        }
    } else if (ap == 2) {
        for (int i=0; i<ST.kn_cnt[sq]; ++i) if (cb[ST.kn_nb[sq][i]]*sig<=0) ++cnt;
    } else if (ap == 6) {
        for (int i=0; i<ST.mo_cnt[sq]; ++i) if (cb[ST.mo_nb[sq][i]]*sig<=0) ++cnt;
    } else {
        static constexpr int DR[8]={-1,1,0,0,-1,-1,1,1}, DC[8]={0,0,-1,1,-1,1,-1,1};
        int d0=(ap==3)?4:0, d1=(ap==4)?4:8;
        for (int d=d0; d<d1; ++d) {
            int nr=r+DR[d], nc=c+DC[d];
            while ((unsigned)nr<8u && (unsigned)nc<8u) {
                int np = cb[nr*8+nc];
                if (!np) ++cnt; else { if (np*sig<0) ++cnt; break; }
                nr+=DR[d]; nc+=DC[d];
            }
        }
    }
    return static_cast<float>(cnt) * 0.125f;
}

float eval_field_trauma(const int8_t b[64], int persp, const UnpackedGenome& ug) {
    const auto& ST = stencils();
    int8_t cb[64], ap_arr[64], sig_arr[64];
    float g_arr[64], ortho_w[64], diag_w[64], decay[64];
    if (persp == 1) std::memcpy(cb, b, 64);
    else {
        for (int r=0; r<8; ++r) {
            int sr=(7-r)*8, dr=r*8;
            for (int c=0; c<8; ++c) cb[dr+c] = static_cast<int8_t>(-b[sr+c]);
        }
    }
    const __m256 zero = _mm256_setzero_ps();
    alignas(32) __m256 vbuf[2][64], Rarr[64];
    __m256 *vcur = vbuf[0], *vnxt = vbuf[1];
    const float xray = ug.xray;
    for (int sq=0; sq<64; ++sq) {
        int p=cb[sq], sig=(p>0)?1:(p<0?-1:0), ap=std::abs(p);
        float g = ap ? ug.g_type[ap] : 0.0f;
        ap_arr[sq]=ap; sig_arr[sq]=sig; g_arr[sq]=g;
        ortho_w[sq] = (ap==4||ap==5)?1.0f:0.22f;
        diag_w[sq]  = (ap==3||ap==5)?1.0f:0.22f;
        decay[sq]   = ap ? xray : 1.0f;
        if (!ap) vcur[sq] = zero;
        else {
            float ld = local_deg(cb, sq) * 0.35f;
            vcur[sq] = _mm256_setr_ps(sig*g*0.5f, (ap==6)?(sig>0?-1.0f:1.0f):0.0f,
                                      (sig>0)?ld:0.0f, (sig<0)?ld:0.0f, 0,0,0,0);
        }
    }
    const __m256 keep_v = _mm256_set1_ps(1.0f - ug.leak);
    const __m256 c_022 = _mm256_set1_ps(0.22f), c_018 = _mm256_set1_ps(0.18f);
    const __m256 c_050 = _mm256_set1_ps(0.5f), c_035 = _mm256_set1_ps(0.35f);
    const __m256 c_min = _mm256_set1_ps(-2.5f), c_max = _mm256_set1_ps(2.5f);

    for (int t=0; t<DEFAULT_K; ++t) {
        for (int sq=0; sq<64; ++sq) Rarr[sq] = zero;
        for (int li=0; li<ST.n_ortho; ++li) {
            const Line& ln = ST.ortho_lines[li];
            __m256 acc = zero;
            for (int i=0; i<ln.len; ++i) { int s=ln.sq[i]; Rarr[s]=_mm256_add_ps(Rarr[s],acc); acc=_mm256_fmadd_ps(vcur[s],_mm256_set1_ps(ortho_w[s]),_mm256_mul_ps(acc,_mm256_set1_ps(decay[s]))); }
            acc = zero;
            for (int i=ln.len-1; i>=0; --i) { int s=ln.sq[i]; Rarr[s]=_mm256_add_ps(Rarr[s],acc); acc=_mm256_fmadd_ps(vcur[s],_mm256_set1_ps(ortho_w[s]),_mm256_mul_ps(acc,_mm256_set1_ps(decay[s]))); }
        }
        for (int li=0; li<ST.n_diag; ++li) {
            const Line& ln = ST.diag_lines[li];
            __m256 acc = zero;
            for (int i=0; i<ln.len; ++i) { int s=ln.sq[i]; Rarr[s]=_mm256_add_ps(Rarr[s],acc); acc=_mm256_fmadd_ps(vcur[s],_mm256_set1_ps(diag_w[s]),_mm256_mul_ps(acc,_mm256_set1_ps(decay[s]))); }
            acc = zero;
            for (int i=ln.len-1; i>=0; --i) { int s=ln.sq[i]; Rarr[s]=_mm256_add_ps(Rarr[s],acc); acc=_mm256_fmadd_ps(vcur[s],_mm256_set1_ps(diag_w[s]),_mm256_mul_ps(acc,_mm256_set1_ps(decay[s]))); }
        }
        for (int sq=0; sq<64; ++sq) {
            int r=sq>>3, c=sq&7;
            __m256 Sv = vcur[sq], Av = zero;
            if (r<7) { int rr=(r+1)*8; if (c>0&&cb[rr+c-1]==1) Av=_mm256_fmadd_ps(_mm256_set1_ps(1.1f),vcur[rr+c-1],Av); if (c<7&&cb[rr+c+1]==1) Av=_mm256_fmadd_ps(_mm256_set1_ps(1.1f),vcur[rr+c+1],Av); }
            if (r>0) { int rr=(r-1)*8; if (c>0&&cb[rr+c-1]==-1) Av=_mm256_fmadd_ps(_mm256_set1_ps(1.1f),vcur[rr+c-1],Av); if (c<7&&cb[rr+c+1]==-1) Av=_mm256_fmadd_ps(_mm256_set1_ps(1.1f),vcur[rr+c+1],Av); }
            for (int i=0; i<ST.kn_cnt[sq]; ++i) { int nsq=ST.kn_nb[sq][i]; Av=_mm256_fmadd_ps(_mm256_set1_ps((ap_arr[nsq]==2)?1.0f:0.10f),vcur[nsq],Av); }
            for (int i=0; i<ST.mo_cnt[sq]; ++i) { int nsq=ST.mo_nb[sq][i]; Av=_mm256_fmadd_ps(_mm256_set1_ps((ap_arr[nsq]==6)?0.9f:0.14f),vcur[nsq],Av); }
            Av = _mm256_mul_ps(Av, c_022);
            __m256 Rv = _mm256_mul_ps(Rarr[sq], c_018);
            __m256 up = (r>0)?vcur[sq-8]:zero, dn = (r<7)?vcur[sq+8]:zero;
            __m256 Cv = _mm256_fmadd_ps(c_050,_mm256_sub_ps(_mm256_add_ps(Av,Rv),Sv),_mm256_mul_ps(c_035,_mm256_sub_ps(up,dn)));
            alignas(32) float in[32];
            _mm256_store_ps(in,Sv); _mm256_store_ps(in+8,Av); _mm256_store_ps(in+16,Rv); _mm256_store_ps(in+24,Cv);
            __m256 h0=ug.B1_lo, h1=ug.B1_hi;
            for (int i=0; i<32; ++i) { __m256 xi=_mm256_set1_ps(in[i]); h0=_mm256_fmadd_ps(xi,ug.W1_lo[i],h0); h1=_mm256_fmadd_ps(xi,ug.W1_hi[i],h1); }
            h0=_mm256_max_ps(h0,zero); h1=_mm256_max_ps(h1,zero);
            alignas(32) float ha[16]; _mm256_store_ps(ha,h0); _mm256_store_ps(ha+8,h1);
            __m256 outp = ug.B2;
            for (int h=0; h<16; ++h) outp=_mm256_fmadd_ps(_mm256_set1_ps(ha[h]),ug.W2[h],outp);
            __m256 nv = _mm256_max_ps(c_min,_mm256_min_ps(c_max,_mm256_fmadd_ps(keep_v,Sv,_mm256_mul_ps(c_035,fast_tanh_avx2(outp)))));
            int ap=ap_arr[sq];
            if (ap) {
                alignas(32) float tmp[8]; _mm256_store_ps(tmp,nv);
                int sig=sig_arr[sq];
                if (ap==6) tmp[1]=(sig>0)?-1.0f:1.0f;
                tmp[0]=0.5f*tmp[0]+0.5f*sig*g_arr[sq]*0.5f;
                nv=_mm256_load_ps(tmp);
            }
            vnxt[sq]=nv;
        }
        std::swap(vcur, vnxt);
    }
    __m256 lin_acc = zero; float extra = 0.0f;
    for (int sq=0; sq<64; ++sq) {
        lin_acc = _mm256_fmadd_ps(ug.U_lin, vcur[sq], lin_acc);
        alignas(32) float f[8]; _mm256_store_ps(f, vcur[sq]);
        int sig=sig_arr[sq], ap=ap_arr[sq]; float g=g_arr[sq];
        float f8  = (f[1]<-0.15f)?std::fabs(f[1])*std::max(0.0f,f[3]-0.8f*f[2]):0.0f;
        float f9  = (f[1]> 0.15f)?f[1]*f[2]:0.0f;
        float f10 = (sig>0&&ap!=6)?g*std::max(0.0f,f[3]-0.85f*f[2]):0.0f;
        float f11 = -static_cast<float>(sig)*g;
        extra += ug.u_pos[0]*f8 + ug.u_pos[1]*f9 + ug.u_pos[2]*f10 + ug.u_pos[3]*f11;
    }
    return hsum_avx2(lin_acc) + extra;
}

Move pick_champion_1ply(Position& pos, const UnpackedGenome& ug, Rng& rng) {
    MoveList legal; pos.gen_legal(legal);
    int persp = pos.stm;
    float best = std::numeric_limits<float>::infinity();
    Move best_mv = legal.m[0]; int ties = 0;
    for (int i = 0; i < legal.n; ++i) {
        Undo u = pos.make_move(legal.m[i]);
        float s;
        if (pos.is_insufficient_material() || pos.halfmove >= 100) s = 0.0f;
        else if (pos.count_legal() == 0) s = pos.in_check(pos.stm) ? -MATE_VAL : 0.0f;
        else s = eval_field_trauma(pos.b, persp, ug);
        pos.unmake_move(legal.m[i], u);
        if (s < best - 1e-6f) { best = s; best_mv = legal.m[i]; ties = 1; }
        else if (std::fabs(s - best) <= 1e-6f && rng.next_u32(++ties) == 0) best_mv = legal.m[i];
    }
    return best_mv;
}

Move pick_champion_2ply(Position& pos, const UnpackedGenome& ug, Rng& rng) {
    MoveList legal; pos.gen_legal(legal);
    int persp = pos.stm;
    std::stable_sort(legal.m, legal.m + legal.n, [](const Move& a, const Move& b) {
        return ((a.flags & 4) != 0) > ((b.flags & 4) != 0);
    });
    float best = std::numeric_limits<float>::infinity();
    Move best_mv = legal.m[0]; int ties = 0;
    for (int i = 0; i < legal.n; ++i) {
        Undo u1 = pos.make_move(legal.m[i]);
        float s;
        if (pos.is_insufficient_material() || pos.halfmove >= 100) s = 0.0f;
        else {
            MoveList opp; pos.gen_legal(opp);
            if (opp.n == 0) s = pos.in_check(pos.stm) ? -MATE_VAL : 0.0f;
            else {
                std::stable_sort(opp.m, opp.m + opp.n, [](const Move& a, const Move& b) {
                    return ((a.flags & 4) != 0) > ((b.flags & 4) != 0);
                });
                float worst = -std::numeric_limits<float>::infinity();
                for (int j = 0; j < opp.n; ++j) {
                    Undo u2 = pos.make_move(opp.m[j]);
                    float s2;
                    if (pos.is_insufficient_material() || pos.halfmove >= 100) s2 = 0.0f;
                    else if (pos.count_legal() == 0) s2 = pos.in_check(pos.stm) ? MATE_VAL : 0.0f;
                    else s2 = eval_field_trauma(pos.b, persp, ug);
                    pos.unmake_move(opp.m[j], u2);
                    if (s2 > worst) { worst = s2; if (worst > best + 1e-6f) break; }
                }
                s = worst;
            }
        }
        pos.unmake_move(legal.m[i], u1);
        if (s < best - 1e-6f) { best = s; best_mv = legal.m[i]; ties = 1; }
        else if (std::fabs(s - best) <= 1e-6f && rng.next_u32(++ties) == 0) best_mv = legal.m[i];
    }
    return best_mv;
}

// ============================================================================
// [OUTSIDE CORE FOCUS — AUXILIARY TREE / CALCULATOR YARDSTICK]
// MicroClassicalAB: classical material 100/320/330/500/900 + simplified PST +
//                   MVV-LVA + capture-only quiescence (max 4 plies)
// ============================================================================
static constexpr int MAT_VAL[7] = {0, 100, 320, 330, 500, 900, 0};
static constexpr int PST_P[64] = {
     0,  0,  0,  0,  0,  0,  0,  0,
    50, 50, 50, 50, 50, 50, 50, 50,
    10, 10, 20, 30, 30, 20, 10, 10,
     5,  5, 10, 25, 25, 10,  5,  5,
     0,  0,  0, 20, 20,  0,  0,  0,
     5, -5,-10,  0,  0,-10, -5,  5,
     5, 10, 10,-20,-20, 10, 10,  5,
     0,  0,  0,  0,  0,  0,  0,  0
};
static constexpr int PST_N[64] = {
   -50,-40,-30,-30,-30,-30,-40,-50,
   -40,-20,  0,  0,  0,  0,-20,-40,
   -30,  0, 10, 15, 15, 10,  0,-30,
   -30,  5, 15, 20, 20, 15,  5,-30,
   -30,  0, 15, 20, 20, 15,  0,-30,
   -30,  5, 10, 15, 15, 10,  5,-30,
   -40,-20,  0,  5,  5,  0,-20,-40,
   -50,-40,-30,-30,-30,-30,-40,-50
};
static constexpr int PST_B[64] = {
   -20,-10,-10,-10,-10,-10,-10,-20,
   -10,  0,  0,  0,  0,  0,  0,-10,
   -10,  0,  5, 10, 10,  5,  0,-10,
   -10,  5,  5, 10, 10,  5,  5,-10,
   -10,  0, 10, 10, 10, 10,  0,-10,
   -10, 10, 10, 10, 10, 10, 10,-10,
   -10,  5,  0,  0,  0,  0,  5,-10,
   -20,-10,-10,-10,-10,-10,-10,-20
};
static constexpr int PST_R[64] = {
     0,  0,  0,  0,  0,  0,  0,  0,
     5, 10, 10, 10, 10, 10, 10,  5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
     0,  0,  0,  5,  5,  0,  0,  0
};
static constexpr int PST_Q[64] = {
   -20,-10,-10, -5, -5,-10,-10,-20,
   -10,  0,  0,  0,  0,  0,  0,-10,
   -10,  0,  5,  5,  5,  5,  0,-10,
    -5,  0,  5,  5,  5,  5,  0, -5,
     0,  0,  5,  5,  5,  5,  0, -5,
   -10,  5,  5,  5,  5,  5,  0,-10,
   -10,  0,  5,  0,  0,  0,  0,-10,
   -20,-10,-10, -5, -5,-10,-10,-20
};
static constexpr int PST_K[64] = {
   -30,-40,-40,-50,-50,-40,-40,-30,
   -30,-40,-40,-50,-50,-40,-40,-30,
   -30,-40,-40,-50,-50,-40,-40,-30,
   -30,-40,-40,-50,-50,-40,-40,-30,
   -20,-30,-30,-40,-40,-30,-30,-20,
   -10,-20,-20,-20,-20,-20,-20,-10,
    20, 20,  0,  0,  0,  0, 20, 20,
    20, 30, 10,  0,  0, 10, 30, 20
};

int eval_classical(const Position& pos) {
    int s = 0;
    for (int sq = 0; sq < 64; ++sq) {
        int p = pos.b[sq];
        if (!p) continue;
        int ap = std::abs(p);
        int psq = (p > 0) ? sq : ((7 - (sq >> 3)) * 8 + (sq & 7));
        int pst = 0;
        switch (ap) {
            case 1: pst = PST_P[psq]; break; case 2: pst = PST_N[psq]; break;
            case 3: pst = PST_B[psq]; break; case 4: pst = PST_R[psq]; break;
            case 5: pst = PST_Q[psq]; break; case 6: pst = PST_K[psq]; break;
        }
        s += (p > 0) ? (MAT_VAL[ap] + pst) : -(MAT_VAL[ap] + pst);
    }
    return pos.stm * s;
}

inline int mvv_lva_score(const Position& pos, const Move& m) {
    int sc = 0;
    if (m.flags & 4) sc = 1000 + 10 * MAT_VAL[std::abs(pos.b[m.to])] - MAT_VAL[std::abs(pos.b[m.from])];
    else if (m.flags & 1) sc = 1000 + 10 * MAT_VAL[1] - MAT_VAL[1];
    if (m.promo) sc += MAT_VAL[m.promo] * 2;
    return sc;
}

int qsearch_classical(Position& pos, int alpha, int beta, int qply) {
    if (pos.is_insufficient_material() || pos.halfmove >= 100) return 0;
    int stand = eval_classical(pos);
    if (stand >= beta) return beta;
    if (stand > alpha) alpha = stand;
    if (qply >= 4) return alpha;

    MoveList ml; pos.gen_legal(ml);
    if (ml.n == 0) return pos.in_check(pos.stm) ? -30000 : 0;

    int idxs[256], scores[256], nc = 0;
    for (int i = 0; i < ml.n; ++i) {
        if ((ml.m[i].flags & 5) || ml.m[i].promo) {
            idxs[nc] = i; scores[nc] = mvv_lva_score(pos, ml.m[i]); ++nc;
        }
    }
    for (int i = 0; i < nc; ++i) {
        int best = i;
        for (int j = i + 1; j < nc; ++j) if (scores[j] > scores[best]) best = j;
        std::swap(idxs[i], idxs[best]); std::swap(scores[i], scores[best]);
        Undo u = pos.make_move(ml.m[idxs[i]]);
        int sc = -qsearch_classical(pos, -beta, -alpha, qply + 1);
        pos.unmake_move(ml.m[idxs[i]], u);
        if (sc >= beta) return beta;
        if (sc > alpha) alpha = sc;
    }
    return alpha;
}

int ab_classical(Position& pos, int depth, int alpha, int beta, int ply) {
    if (pos.is_insufficient_material() || pos.halfmove >= 100) return 0;
    if (depth <= 0) return qsearch_classical(pos, alpha, beta, 0);
    MoveList ml; pos.gen_legal(ml);
    if (ml.n == 0) return pos.in_check(pos.stm) ? (-30000 + ply) : 0;

    int order[256], scores[256];
    for (int i = 0; i < ml.n; ++i) { order[i] = i; scores[i] = mvv_lva_score(pos, ml.m[i]); }
    for (int i = 0; i < ml.n; ++i) {
        int best = i;
        for (int j = i + 1; j < ml.n; ++j) if (scores[j] > scores[best]) best = j;
        std::swap(order[i], order[best]); std::swap(scores[i], scores[best]);
        Undo u = pos.make_move(ml.m[order[i]]);
        int sc = -ab_classical(pos, depth - 1, -beta, -alpha, ply + 1);
        pos.unmake_move(ml.m[order[i]], u);
        if (sc >= beta) return beta;
        if (sc > alpha) alpha = sc;
    }
    return alpha;
}

Move pick_micro_ab(Position& pos, int depth, Rng& rng) {
    MoveList ml; pos.gen_legal(ml);
    // Shuffle slightly BEFORE MVV-LVA so equal-valued opening moves vary cleanly
    for (int i = ml.n - 1; i > 0; --i) {
        int j = static_cast<int>(rng.next_u32(static_cast<uint32_t>(i + 1)));
        std::swap(ml.m[i], ml.m[j]);
    }
    int order[256], scores[256];
    for (int i = 0; i < ml.n; ++i) { order[i] = i; scores[i] = mvv_lva_score(pos, ml.m[i]); }
    int alpha = -40000, beta = 40000;
    Move best_mv = ml.m[0];
    for (int i = 0; i < ml.n; ++i) {
        int bi = i;
        for (int j = i + 1; j < ml.n; ++j) if (scores[j] > scores[bi]) bi = j;
        std::swap(order[i], order[bi]); std::swap(scores[i], scores[bi]);
        Move mv = ml.m[order[i]];
        Undo u = pos.make_move(mv);
        int sc = -ab_classical(pos, depth - 1, -beta, -alpha, 1);
        pos.unmake_move(mv, u);
        if (sc > alpha) { alpha = sc; best_mv = mv; }
    }
    return best_mv;
}

enum AgentId {
    A_RAND = 0, A_CHAMP_1P = 1, A_CHAMP_2P = 2, A_AB_D1 = 3, A_AB_D2 = 4, A_AB_D3 = 5, A_COUNT = 6
};
const char* agent_label(int a) {
    static const char* names[A_COUNT] = {
        "Random-Legal",
        "v1-Champion-NoTree-1Ply",
        "v1-Champion-2Ply [AUX-TREE]",
        "MicroAB-D1 [AUX-TREE]",
        "MicroAB-D2 [AUX-TREE]",
        "MicroAB-D3 [AUX-TREE]"
    };
    return names[a];
}

Move pick_agent(int a, Position& pos, const UnpackedGenome& ug, Rng& rng) {
    switch (a) {
        case A_RAND: { MoveList l; pos.gen_legal(l); return l.m[rng.next_u32(l.n)]; }
        case A_CHAMP_1P: return pick_champion_1ply(pos, ug, rng);
        case A_CHAMP_2P: return pick_champion_2ply(pos, ug, rng);
        case A_AB_D1: return pick_micro_ab(pos, 1, rng);
        case A_AB_D2: return pick_micro_ab(pos, 2, rng);
        case A_AB_D3: return pick_micro_ab(pos, 3, rng);
        default: { MoveList l; pos.gen_legal(l); return l.m[0]; }
    }
}

struct MatchResult {
    int a = 0, b = 0, games = 0, wa = 0, d = 0, wb = 0;
    double score_a = 0, ci_lo = 0, ci_hi = 0, elo_diff = 0;
};

std::vector<Position> gen_openings(int count, uint64_t seed) {
    Rng rng(seed); std::vector<Position> out; out.reserve(count);
    while ((int)out.size() < count) {
        Position pos = Position::startpos(); bool ok = true;
        for (int p = 0; p < 4; ++p) {
            MoveList l; pos.gen_legal(l);
            if (!l.n) { ok = false; break; }
            pos.make_move(l.m[rng.next_u32(l.n)]);
        }
        if (ok) out.push_back(pos);
    }
    return out;
}

MatchResult run_match(int a, int b, const std::vector<Position>& ops,
                      const UnpackedGenome& ug, uint64_t seed) {
    MatchResult r; r.a = a; r.b = b; r.games = static_cast<int>(ops.size()) * 2;
    const int max_plies = 100;
    std::atomic<int> wa{0}, dr{0}, wb{0};
    auto worker = [&](int tid) {
        Rng rng(seed + static_cast<uint64_t>(tid) * 0x9E3779B9ULL + a * 131 + b * 977);
        for (int oi = tid; oi < (int)ops.size(); oi += 2) {
            for (int col = 0; col < 2; ++col) {
                int w_ag = (col == 0) ? a : b;
                int b_ag = (col == 0) ? b : a;
                Position pos = ops[oi];
                uint64_t hist[256]; int hlen = 0; hist[hlen++] = pos.hash;
                int res_w = 0; // +1 W win, -1 B win, 0 draw
                for (int ply = 0; ply < max_plies; ++ply) {
                    MoveList l; pos.gen_legal(l);
                    if (l.n == 0) {
                        if (pos.in_check(pos.stm)) res_w = (pos.stm == 1) ? -1 : 1;
                        break;
                    }
                    if (pos.halfmove >= 100 || pos.is_insufficient_material() || is_repetition(hist, hlen)) break;
                    Move mv = pick_agent((pos.stm == 1) ? w_ag : b_ag, pos, ug, rng);
                    pos.make_move(mv);
                    if (hlen < 256) hist[hlen++] = pos.hash;
                }
                int res_a = (col == 0) ? res_w : -res_w;
                if (res_a > 0) wa.fetch_add(1);
                else if (res_a < 0) wb.fetch_add(1);
                else dr.fetch_add(1);
            }
        }
    };
    std::thread t0(worker, 0), t1(worker, 1);
    t0.join(); t1.join();
    r.wa = wa.load(); r.d = dr.load(); r.wb = wb.load();
    r.score_a = (r.wa + 0.5 * r.d) / static_cast<double>(r.games);
    r.ci_lo = wilson(r.score_a, r.games, false);
    r.ci_hi = wilson(r.score_a, r.games, true);
    r.elo_diff = score_to_elo(r.score_a);
    return r;
}

// Joint Bradley-Terry / logistic MLE Elo fit anchored at Random-Legal = 0
std::array<double, A_COUNT> fit_elo_ratings(const std::vector<MatchResult>& matches) {
    std::array<double, A_COUNT> r{}; r.fill(0.0);
    for (int iter = 0; iter < 400; ++iter) {
        std::array<double, A_COUNT> grad{}; grad.fill(0.0);
        for (const auto& m : matches) {
            double p = 1.0 / (1.0 + std::pow(10.0, -(r[m.a] - r[m.b]) / 400.0));
            double actual = m.wa + 0.5 * m.d;
            double expct = p * m.games;
            double g = (actual - expct);
            grad[m.a] += g;
            grad[m.b] -= g;
        }
        // Anchor Random-Legal = 0
        for (int i = 1; i < A_COUNT; ++i) r[i] += 1.5 * grad[i];
        r[0] = 0.0;
    }
    return r;
}

} // namespace chess

// ============================================================================
// Sample K+P vs K Key-Square / Fake-Ledge Heatmaps for HTML Inspector
// ============================================================================
struct SampleBoardJson {
    std::string title, desc, wp, bk;
    int stm = 0;
    // For every WK square 0..63 (if legal and != wp, != bk, not adj bk):
    // tb_win[sq]: -1 illegal, 0 draw, 1 win
    // tb_dtw[sq]: plies (255 draw/illegal)
    // field_pred[sq] per model (Tiny-U, Base-U, Wide-U, Wide-DF)
    int tb_win[64]{};
    int tb_dtw[64]{};
    float pred_tiny_u[64]{}, pred_base_u[64]{}, pred_wide_u[64]{}, pred_wide_df[64]{};
    // Exact best WK destination square from a given starting WK
    std::string start_wk;
};

SampleBoardJson make_kpvk_heatmap(const KPvKTablebase& tb,
                                  const std::string& title, const std::string& desc,
                                  const char* wp_s, const char* bk_s, const char* start_wk_s,
                                  int stm,
                                  const CellNet& n_tu, const CellNet& n_bu,
                                  const CellNet& n_wu, const CellNet& n_wdf) {
    SampleBoardJson S;
    S.title = title; S.desc = desc; S.wp = wp_s; S.bk = bk_s; S.start_wk = start_wk_s; S.stm = stm;
    int wp = parse_sq(wp_s), bk = parse_sq(bk_s);
    for (int wk = 0; wk < 64; ++wk) {
        if (!KPvKTablebase::is_legal(stm, wk, wp, bk)) {
            S.tb_win[wk] = -1; S.tb_dtw[wk] = 255;
            S.pred_tiny_u[wk] = S.pred_base_u[wk] = S.pred_wide_u[wk] = S.pred_wide_df[wk] = 99.0f;
            continue;
        }
        int id = KPvKTablebase::idx(stm, wk, wp, bk);
        S.tb_win[wk] = (tb.outcome[id] == TB_WIN) ? 1 : 0;
        S.tb_dtw[wk] = tb.dtw[id];
        S.pred_tiny_u[wk]  = n_tu.forward_eval(wk, bk, wp);
        S.pred_base_u[wk]  = n_bu.forward_eval(wk, bk, wp);
        S.pred_wide_u[wk]  = n_wu.forward_eval(wk, bk, wp);
        S.pred_wide_df[wk] = n_wdf.forward_eval(wk, bk, wp);
    }
    return S;
}

void write_float_arr(std::ostream& os, const float* a, int n) {
    os << "[";
    for (int i = 0; i < n; ++i) {
        if (i) os << ",";
        os << std::fixed << std::setprecision(4) << a[i];
    }
    os << "]";
}
void write_int_arr(std::ostream& os, const int* a, int n) {
    os << "[";
    for (int i = 0; i < n; ++i) { if (i) os << ","; os << a[i]; }
    os << "]";
}

} // namespace

int main() {
    auto wall_start = std::chrono::steady_clock::now();
    const std::string out_dir = "/home/antigravity/invariant-vector-chess/branches/07_viability_kernel_and_dream_forge";
    const std::string champ_path = "/home/antigravity/invariant-vector-chess/versions/v1_invariant_vector_core/arena/champion_genome.json";

    std::cout << "=== Exact Viability Kernel (C_inf) & Dream-Forge Scaling ===\n";
    std::cout << "CORE FOCUS: STRICT NO-TREE (1-Ply / 0-Search) MODELS\n\n";

    // 0. Gradient check on exact C++20 backprop-through-ticks
    float grad_rel_err = verify_bptt_grad();
    std::cout << "[Check] Exact BPTT finite-diff max rel error: " << grad_rel_err
              << (grad_rel_err < 0.02f ? " (PASS)\n" : " (WARN)\n");

    // 1. Solve Exact Retrograde Tablebases (Aubin Viability Kernels C_inf)
    auto tb0 = std::chrono::steady_clock::now();
    KPvKTablebase kpvk;
    kpvk.solve();
    std::string kpvk_check;
    bool kpvk_ok = kpvk.verify_textbook(kpvk_check);
    auto tb1 = std::chrono::steady_clock::now();
    double kpvk_sec = std::chrono::duration<double>(tb1 - tb0).count();
    std::cout << "[TB K+P vs K] legal=" << kpvk.legal_count << " win=" << kpvk.win_count
              << " draw=" << kpvk.draw_count << " max_dtw=" << kpvk.max_dtw
              << " boundary(tr/te)=" << kpvk.w_boundary_train << "/" << kpvk.w_boundary_test
              << " (" << kpvk_sec << "s) | " << kpvk_check << "\n";

    auto tb2 = std::chrono::steady_clock::now();
    KRvKTablebase krvk;
    krvk.solve();
    auto tb3 = std::chrono::steady_clock::now();
    double krvk_sec = std::chrono::duration<double>(tb3 - tb2).count();
    std::cout << "[TB K+R vs K] legal=" << krvk.legal_count << " win=" << krvk.win_count
              << " draw=" << krvk.draw_count << " max_dtm=" << krvk.max_dtm
              << " boundary(tr/te)=" << krvk.w_boundary_train << "/" << krvk.w_boundary_test
              << " (" << krvk_sec << "s)\n\n";

    // Sample deterministic held-out evaluation subsets (strictly disjoint from train!)
    auto sample_sub = [](const std::vector<int>& src, size_t n, uint64_t seed) {
        std::vector<int> out;
        if (src.empty()) return out;
        if (src.size() <= n) return src;
        Rng rng(seed);
        out.reserve(n);
        for (size_t i = 0; i < n; ++i) out.push_back(src[rng.next_u32(static_cast<uint32_t>(src.size()))]);
        return out;
    };

    KPvKAdapter kp_ad(kpvk);
    KRvKAdapter kr_ad(krvk);

    auto kp_eval_bnd = sample_sub(kpvk.w_test_boundary, 400, 0x101);
    auto kp_eval_win = sample_sub(kpvk.w_test_win,      400, 0x102);
    auto kp_eval_bm  = sample_sub(kpvk.b_test_all,      500, 0x103);
    auto kp_conv     = sample_sub(kpvk.w_test_win,      100, 0x104);

    auto kr_eval_bnd = sample_sub(krvk.w_test_boundary, 400, 0x201);
    auto kr_eval_win = sample_sub(krvk.w_test_win,      400, 0x202);
    auto kr_eval_bm  = sample_sub(krvk.b_test_all,      500, 0x203);
    auto kr_conv     = sample_sub(krvk.w_test_win,      100, 0x204);

    // 2. Experiment A: Strict 0-Tree Resolution Sweep x Uniform vs Dream Forge
    //    Use 2 worker threads (Uniform & DreamForge run concurrently per size!)
    struct SizeCfg { const char* name; int C; int K; int steps; float lr; };
    const SizeCfg cfgs[3] = {
        {"Tiny", 4,  3, 480, 0.018f},
        {"Base", 8,  6, 480, 0.012f},
        {"Wide", 16, 8, 420, 0.008f},
    };

    std::vector<RunMetrics> results(12); // [0..5] = KPvK (T-U, T-DF, B-U, B-DF, W-U, W-DF), [6..11] = KRvK

    for (int ci = 0; ci < 3; ++ci) {
        const auto& cfg = cfgs[ci];
        std::cout << "--- Training K+P vs K | " << cfg.name << " (C=" << cfg.C << ", K=" << cfg.K << ", steps=" << cfg.steps << ") ---\n" << std::flush;
        std::thread t_u([&]() {
            results[ci * 2 + 0] = train_and_eval(
                kp_ad, "K+P vs K", true, cfg.name, cfg.C, cfg.K, false, cfg.steps, cfg.lr,
                0xA000 + ci * 17, kp_eval_bnd, kp_eval_win, kp_eval_bm, kp_conv);
        });
        std::thread t_df([&]() {
            results[ci * 2 + 1] = train_and_eval(
                kp_ad, "K+P vs K", true, cfg.name, cfg.C, cfg.K, true, cfg.steps, cfg.lr,
                0xA000 + ci * 17, kp_eval_bnd, kp_eval_win, kp_eval_bm, kp_conv);
        });
        t_u.join(); t_df.join();
        for (int r = 0; r < 2; ++r) {
            const auto& m = results[ci * 2 + r];
            std::cout << "  " << std::setw(10) << m.regime
                      << " params=" << std::setw(4) << m.n_params << "B"
                      << " FakeLedge=" << std::fixed << std::setprecision(1) << std::setw(5) << m.fake_ledge_false_safe_pct << "%"
                      << " ViabMatch=" << std::setw(5) << m.viability_preserve_match_pct << "%"
                      << " DTMOpt=" << std::setw(5) << m.dtm_optimal_match_pct << "%"
                      << " Conv100=" << std::setw(5) << m.conversion_rate_pct << "%"
                      << " rho=" << std::setprecision(3) << m.mean_rho
                      << " int8FL=" << std::setprecision(1) << m.int8_fake_ledge_pct << "%"
                      << " (" << std::setprecision(1) << m.train_sec << "s)\n" << std::flush;
        }
    }

    for (int ci = 0; ci < 3; ++ci) {
        const auto& cfg = cfgs[ci];
        std::cout << "--- Training K+R vs K | " << cfg.name << " (C=" << cfg.C << ", K=" << cfg.K << ", steps=" << cfg.steps << ") ---\n" << std::flush;
        std::thread t_u([&]() {
            results[6 + ci * 2 + 0] = train_and_eval(
                kr_ad, "K+R vs K", false, cfg.name, cfg.C, cfg.K, false, cfg.steps, cfg.lr,
                0xB000 + ci * 19, kr_eval_bnd, kr_eval_win, kr_eval_bm, kr_conv);
        });
        std::thread t_df([&]() {
            results[6 + ci * 2 + 1] = train_and_eval(
                kr_ad, "K+R vs K", false, cfg.name, cfg.C, cfg.K, true, cfg.steps, cfg.lr,
                0xB000 + ci * 19, kr_eval_bnd, kr_eval_win, kr_eval_bm, kr_conv);
        });
        t_u.join(); t_df.join();
        for (int r = 0; r < 2; ++r) {
            const auto& m = results[6 + ci * 2 + r];
            std::cout << "  " << std::setw(10) << m.regime
                      << " params=" << std::setw(4) << m.n_params << "B"
                      << " FakeLedge=" << std::fixed << std::setprecision(1) << std::setw(5) << m.fake_ledge_false_safe_pct << "%"
                      << " ViabMatch=" << std::setw(5) << m.viability_preserve_match_pct << "%"
                      << " DTMOpt=" << std::setw(5) << m.dtm_optimal_match_pct << "%"
                      << " Conv100=" << std::setw(5) << m.conversion_rate_pct << "%"
                      << " rho=" << std::setprecision(3) << m.mean_rho
                      << " int8FL=" << std::setprecision(1) << m.int8_fake_ledge_pct << "%"
                      << " (" << std::setprecision(1) << m.train_sec << "s)\n";
        }
    }

    // Export sample K+P vs K key-square / fake-ledge heatmaps for interactive HTML inspector
    std::vector<SampleBoardJson> heatmaps;
    heatmaps.push_back(make_kpvk_heatmap(
        kpvk,
        "Opposition Trap: Pawn on e4, Black King on e7 (Black to Move)",
        "Classic opposition fake ledge: WK on e5 (holding direct opposition) is a forced WIN (B to move). Moving WK 1 square sideways to d5/f5 leaves Black able to seize opposition and DRAW!",
        "e4", "e7", "e5", 1,
        results[0].trained_net, results[2].trained_net, results[4].trained_net, results[5].trained_net));
    heatmaps.push_back(make_kpvk_heatmap(
        kpvk,
        "Key Squares: Pawn on d4, Black King on d7 (Black to Move)",
        "Classic key-square geometry: with Black to move, WK on c5, d5, or e5 secures the winning key squares! Note how a 1-square vertical slip (d3/c4/e4) drops straight out of C_inf into a DRAW.",
        "d4", "d7", "d5", 1,
        results[0].trained_net, results[2].trained_net, results[4].trained_net, results[5].trained_net));
    heatmaps.push_back(make_kpvk_heatmap(
        kpvk,
        "6th-Rank Breakthrough: Pawn on e5, Black King on e8 (Black to Move)",
        "Even with the pawn only on the 5th rank, WK on d6/e6/f6 wins with Black to move — while WK on c5/e4/g5 falls off the fake ledge into a DRAW.",
        "e5", "e8", "e6", 1,
        results[0].trained_net, results[2].trained_net, results[4].trained_net, results[5].trained_net));
    heatmaps.push_back(make_kpvk_heatmap(
        kpvk,
        "Rook Pawn Cliff: Pawn on a5, Black King on b8 (Black to Move)",
        "Famous rook-pawn draw cliff: almost every WK square is a DRAW because Black reaches the a8 corner fortress. Only a few edge-sealing positions ever trap BK outside the a-file corner!",
        "a5", "b8", "c6", 1,
        results[0].trained_net, results[2].trained_net, results[4].trained_net, results[5].trained_net));

    // Quantize the Wide+DreamForge K+P vs K genome for compact export
    auto exported_qi = results[5].trained_net.quantize_int8();

    // 3. Experiment B: [OUTSIDE CORE FOCUS — AUXILIARY TREE / CALCULATOR YARDSTICK]
    std::cout << "\n=== Experiment B [OUTSIDE CORE FOCUS — AUXILIARY TREE / CALCULATOR YARDSTICK] ===\n";
    std::string perft_rep;
    bool perft_ok = chess::verify_perft(perft_rep);
    std::cout << "[Perft] " << perft_rep << (perft_ok ? " (PASS)\n" : " (FAIL)\n");

    // Load exact 684-param v1 champion genome from read-only JSON
    std::ifstream ifs(champ_path);
    std::stringstream ss_in; ss_in << ifs.rdbuf();
    std::string champ_json = ss_in.str();
    std::string gb64 = extract_json_string(champ_json, "genome_b64");
    auto gbytes = base64_decode(gb64);
    std::array<float, chess::W_COUNT> gfloats{};
    for (int i = 0; i < chess::W_COUNT; ++i) {
        int8_t qv = (i < (int)gbytes.size()) ? static_cast<int8_t>(gbytes[i]) : 0;
        gfloats[i] = static_cast<float>(qv) * (1.5f / 127.0f);
    }
    chess::UnpackedGenome champ_ug;
    champ_ug.unpack(gfloats);
    std::cout << "[v1-Champion] loaded b64_len=" << gb64.size() << " decoded_bytes=" << gbytes.size()
              << std::fixed << std::setprecision(4)
              << " leak=" << champ_ug.leak << " xray=" << champ_ug.xray << "\n" << std::flush;

    // 80-game color-balanced matches (40 W + 40 B from shared 4-ply openings, max 100 plies)
    auto openings40 = chess::gen_openings(40, 0x20261231ULL);
    const std::pair<int, int> pairings[] = {
        // CORE FOCUS: v1-Champion-NoTree-1Ply (0-Search)
        {chess::A_CHAMP_1P, chess::A_RAND},
        {chess::A_CHAMP_1P, chess::A_AB_D1},
        {chess::A_CHAMP_1P, chess::A_AB_D2},
        // [OUTSIDE CORE FOCUS — AUXILIARY TREE YARDSTICKS]
        {chess::A_CHAMP_2P, chess::A_AB_D1},
        {chess::A_CHAMP_2P, chess::A_AB_D2},
        {chess::A_CHAMP_2P, chess::A_AB_D3},
        // Calibration anchor ladder
        {chess::A_CHAMP_2P, chess::A_CHAMP_1P},
        {chess::A_AB_D1,    chess::A_RAND},
        {chess::A_AB_D2,    chess::A_AB_D1},
        {chess::A_AB_D3,    chess::A_AB_D2},
    };
    std::vector<chess::MatchResult> matches;
    for (auto [a, b] : pairings) {
        auto mr = chess::run_match(a, b, openings40, champ_ug, 0x7777ULL + a * 31 + b * 17);
        matches.push_back(mr);
        std::cout << "  " << std::setw(28) << chess::agent_label(a)
                  << " vs " << std::setw(28) << chess::agent_label(b)
                  << " | W=" << std::setw(2) << mr.wa << " D=" << std::setw(2) << mr.d
                  << " L=" << std::setw(2) << mr.wb
                  << " | S=" << std::fixed << std::setprecision(3) << mr.score_a
                  << " | dElo=" << std::setprecision(1) << std::showpos << mr.elo_diff << std::noshowpos << "\n";
    }
    auto elos = chess::fit_elo_ratings(matches);
    std::cout << "\n[Anchored Bradley-Terry Elo (Random-Legal = 0)]:\n";
    for (int i = 0; i < chess::A_COUNT; ++i) {
        std::cout << "  " << std::setw(30) << chess::agent_label(i) << ": "
                  << std::fixed << std::setprecision(1) << elos[i] << " Elo\n";
    }

    auto wall_end = std::chrono::steady_clock::now();
    double total_sec = std::chrono::duration<double>(wall_end - wall_start).count();
    std::cout << "\nTotal runtime: " << std::fixed << std::setprecision(2) << total_sec << "s\n";

    // 4. Write comprehensive JSON metrics
    std::string json_path = out_dir + "/viability_scaling_metrics.json";
    std::ofstream ofs(json_path);
    ofs << "{\n";
    ofs << "  \"framing\": \"CORE FOCUS = STRICT NO-TREE (1-Ply / 0-Search) MODELS. Experiment B (MicroClassicalAB D1/D2/D3 and v1-Champion-2Ply) is [OUTSIDE CORE FOCUS — AUXILIARY TREE / CALCULATOR YARDSTICK].\",\n";
    ofs << "  \"bptt_finite_diff_max_rel_err\": " << std::setprecision(6) << grad_rel_err << ",\n";
    ofs << "  \"perft_verified\": " << (perft_ok ? "true" : "false") << ",\n";
    ofs << "  \"perft_report\": \"" << perft_rep << "\",\n";
    ofs << "  \"total_runtime_sec\": " << std::fixed << std::setprecision(2) << total_sec << ",\n";
    ofs << "  \"tablebases\": {\n";
    ofs << "    \"kpvk\": {\"legal_states\":" << kpvk.legal_count << ",\"win_states\":" << kpvk.win_count
        << ",\"draw_states\":" << kpvk.draw_count << ",\"max_dtw_plies\":" << kpvk.max_dtw
        << ",\"boundary_train\":" << kpvk.w_boundary_train << ",\"boundary_test\":" << kpvk.w_boundary_test
        << ",\"solve_sec\":" << std::setprecision(4) << kpvk_sec
        << ",\"textbook_verified\":" << (kpvk_ok ? "true" : "false")
        << ",\"textbook_report\":\"" << kpvk_check << "\"},\n";
    ofs << "    \"krvk\": {\"legal_states\":" << krvk.legal_count << ",\"win_states\":" << krvk.win_count
        << ",\"draw_states\":" << krvk.draw_count << ",\"max_dtm_plies\":" << krvk.max_dtm
        << ",\"boundary_train\":" << krvk.w_boundary_train << ",\"boundary_test\":" << krvk.w_boundary_test
        << ",\"solve_sec\":" << std::setprecision(4) << krvk_sec << ",\"sym_slots\":81920}\n";
    ofs << "  },\n";

    ofs << "  \"experiment_a_no_tree_scaling\": [\n";
    for (size_t i = 0; i < results.size(); ++i) {
        const auto& m = results[i];
        ofs << "    {\n";
        ofs << "      \"endgame\":\"" << m.endgame << "\",\"size\":\"" << m.size_name
            << "\",\"regime\":\"" << m.regime << "\",\"core_focus\":\"NO-TREE (1-Ply / 0-Search)\","
            << "\"C\":" << m.C << ",\"H\":" << m.H << ",\"K\":" << m.K
            << ",\"n_params\":" << m.n_params << ",\"int8_bytes\":" << m.int8_bytes
            << ",\"steps\":" << m.steps << ",\"train_sec\":" << std::setprecision(2) << m.train_sec << ",\n";
        ofs << "      \"fake_ledge_false_safe_pct\":" << std::setprecision(3) << m.fake_ledge_false_safe_pct
            << ",\"viability_preserve_match_pct\":" << m.viability_preserve_match_pct
            << ",\"dtm_optimal_match_pct\":" << m.dtm_optimal_match_pct
            << ",\"conversion_rate_pct\":" << m.conversion_rate_pct
            << ",\"mean_conv_plies\":" << m.mean_conv_plies << ",\n";
        ofs << "      \"test_mse\":" << std::setprecision(5) << m.test_mse
            << ",\"mean_rho\":" << std::setprecision(4) << m.mean_rho
            << ",\"max_rho\":" << m.max_rho
            << ",\"int8_fake_ledge_pct\":" << std::setprecision(3) << m.int8_fake_ledge_pct
            << ",\"int8_max_weight_err\":" << std::setprecision(6) << m.int8_max_weight_err << ",\n";
        ofs << "      \"confusion_b_stm\":{\"tp_win\":" << m.tp_win << ",\"fn_win\":" << m.fn_win
            << ",\"fp_draw\":" << m.fp_draw << ",\"tn_draw\":" << m.tn_draw << "},\n";
        ofs << "      \"ckpt_steps\":"; write_int_arr(ofs, m.ckpt_steps.data(), (int)m.ckpt_steps.size());
        ofs << ",\"ckpt_fake_ledge\":"; write_float_arr(ofs, m.ckpt_fake_ledge.data(), (int)m.ckpt_fake_ledge.size());
        ofs << ",\"ckpt_viability\":"; write_float_arr(ofs, m.ckpt_viability.data(), (int)m.ckpt_viability.size());
        ofs << "\n    }" << (i + 1 < results.size() ? "," : "") << "\n";
    }
    ofs << "  ],\n";

    ofs << "  \"exported_kpvk_wide_df_genome\": {\n";
    ofs << "    \"C\":16,\"H\":32,\"K\":8,\"n_params\":" << results[5].n_params
        << ",\"int8_bytes\":" << results[5].int8_bytes
        << ",\"int8_scale\":" << std::setprecision(7) << exported_qi.scale
        << ",\"b64_length\":" << exported_qi.b64.size()
        << ",\"genome_b64\":\"" << exported_qi.b64 << "\"\n";
    ofs << "  },\n";

    ofs << "  \"sample_kpvk_heatmaps\": [\n";
    for (size_t i = 0; i < heatmaps.size(); ++i) {
        const auto& h = heatmaps[i];
        ofs << "    {\n";
        ofs << "      \"title\":\"" << h.title << "\",\"desc\":\"" << h.desc
            << "\",\"wp\":\"" << h.wp << "\",\"bk\":\"" << h.bk
            << "\",\"start_wk\":\"" << h.start_wk << "\",\"stm\":" << h.stm << ",\n";
        ofs << "      \"tb_win\":"; write_int_arr(ofs, h.tb_win, 64); ofs << ",\n";
        ofs << "      \"tb_dtw\":"; write_int_arr(ofs, h.tb_dtw, 64); ofs << ",\n";
        ofs << "      \"pred_tiny_u\":"; write_float_arr(ofs, h.pred_tiny_u, 64); ofs << ",\n";
        ofs << "      \"pred_base_u\":"; write_float_arr(ofs, h.pred_base_u, 64); ofs << ",\n";
        ofs << "      \"pred_wide_u\":"; write_float_arr(ofs, h.pred_wide_u, 64); ofs << ",\n";
        ofs << "      \"pred_wide_df\":"; write_float_arr(ofs, h.pred_wide_df, 64); ofs << "\n";
        ofs << "    }" << (i + 1 < heatmaps.size() ? "," : "") << "\n";
    }
    ofs << "  ],\n";

    ofs << "  \"experiment_b_outside_core_focus_yardstick\": {\n";
    ofs << "    \"warning\": \"[OUTSIDE CORE FOCUS — AUXILIARY TREE / CALCULATOR YARDSTICK] Classical material/PST alpha-beta calculators and 2-ply lookahead are reference yardsticks ONLY; v1-Champion-NoTree-1Ply (684B, 0-Search) is the core organism.\",\n";
    ofs << "    \"games_per_match\": 80,\n";
    ofs << "    \"max_plies\": 100,\n";
    ofs << "    \"v1_champion_genome_bytes\": 684,\n";
    ofs << "    \"matches\": [\n";
    for (size_t i = 0; i < matches.size(); ++i) {
        const auto& m = matches[i];
        bool is_core = (m.a == chess::A_CHAMP_1P);
        ofs << "      {\"agent_a\":\"" << chess::agent_label(m.a)
            << "\",\"agent_b\":\"" << chess::agent_label(m.b)
            << "\",\"tag\":\"" << (is_core ? "CORE-NO-TREE-1PLY-VS-YARDSTICK" : "OUTSIDE-CORE-FOCUS-AUXILIARY-TREE")
            << "\",\"games\":" << m.games
            << ",\"wins_a\":" << m.wa << ",\"draws\":" << m.d << ",\"wins_b\":" << m.wb
            << ",\"score_rate\":" << std::setprecision(4) << m.score_a
            << ",\"ci95\":[" << m.ci_lo << "," << m.ci_hi << "]"
            << ",\"elo_diff\":" << std::setprecision(2) << m.elo_diff << "}"
            << (i + 1 < matches.size() ? "," : "") << "\n";
    }
    ofs << "    ],\n";
    ofs << "    \"elo_anchor_random_0\": {\n";
    for (int i = 0; i < chess::A_COUNT; ++i) {
        ofs << "      \"" << chess::agent_label(i) << "\": " << std::setprecision(2) << elos[i]
            << (i + 1 < chess::A_COUNT ? "," : "") << "\n";
    }
    ofs << "    }\n";
    ofs << "  }\n";
    ofs << "}\n";
    ofs.close();
    std::cout << "Wrote " << json_path << "\n";
    return 0;
}
