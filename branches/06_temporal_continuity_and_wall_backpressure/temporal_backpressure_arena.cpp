// temporal_backpressure_arena.cpp
// CORE FOCUS = STRICT NO-TREE (0-SEARCH) MODELS
// NoTree-Coherent-v2 (W_COUNT = 700, 700 signed int8 bytes / 936 Base64 chars)
//
// Cures 3 pure-field limitations of v1 WITHOUT adding any branching search tree:
//   1. Cross-Turn Persistent Field Memory via exact Z2 rank-flip involution Pi_Z2,
//      plus learnable Tissue-Tear Penalty and Position-Level Critical-Slowing Penalty (rho).
//   2. Reflective Wall-Impedance Back-Pressure (off-board rays, locked pawn walls,
//      and king/knight off-board corners).
//   3. Dual-Regime Per-Channel Leak Vector leak[0..7].
//
// Note: Any 2-ply comparison model (v1-Champion-2Ply) is strictly tagged:
//   [OUTSIDE CORE FOCUS — AUXILIARY 2-PLY TREE YARDSTICK]

#include <algorithm>
#include <array>
#include <atomic>
#include <cctype>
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

constexpr int V1_W_COUNT = 684;
constexpr int W_COUNT = 700;
constexpr int NUM_GENS = 100;
constexpr int POP_PAIRS = 16;   // 32 individuals = 16 antithetic pairs
constexpr int POP_SIZE = POP_PAIRS * 2;
constexpr int DEFAULT_K = 6;
constexpr int CHECK_K = 10;
constexpr int MAX_THREADS = 2;  // Keep CPU footprint <= 2 threads for parallel agents

constexpr int EMPTY = 0;
constexpr int WP = 1, WN = 2, WB = 3, WR = 4, WQ = 5, WK = 6;
constexpr int BP = -1, BN = -2, BB = -3, BR = -4, BQ = -5, BK = -6;
constexpr uint8_t CR_WK = 1, CR_WQ = 2, CR_BK = 4, CR_BQ = 8;

inline float fast_sigmoid(float x) {
    if (x >= 0.0f) {
        float e = std::exp(-x);
        return 1.0f / (1.0f + e);
    }
    float e = std::exp(x);
    return e / (1.0f + e);
}

inline float softplus(float x) {
    return (x > 20.0f) ? x : std::log1p(std::exp(x));
}

inline float clampf(float x, float lo, float hi) {
    return x < lo ? lo : (x > hi ? hi : x);
}

// Branchless AVX2 [7/6] Pade tanh (max abs error < 5e-6 over real line)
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

inline float vec_l2_avx2(__m256 v) {
    return std::sqrt(std::max(0.0f, hsum_avx2(_mm256_mul_ps(v, v))));
}

// ============================================================================
// Deterministic PRNG
// ============================================================================
struct Rng {
    uint64_t s;
    explicit Rng(uint64_t seed = 0x9E3779B97F4A7C15ULL)
        : s(seed ? seed : 0xCAFEBABEDEADBEEFULL) {}

    uint64_t next_u64() {
        uint64_t x = s;
        x ^= x >> 12;
        x ^= x << 25;
        x ^= x >> 27;
        s = x;
        return x * 0x2545F4914F6CDD1DULL;
    }
    uint32_t next_u32(uint32_t n) { return static_cast<uint32_t>(next_u64() % n); }
    float next_f01() { return static_cast<float>((next_u64() >> 40) * (1.0 / 16777216.0)); }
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

// ============================================================================
// Quantization & Base64
// ============================================================================
template <int N>
std::array<int8_t, N> quantize_genome(const std::array<float, N>& w) {
    std::array<int8_t, N> q{};
    constexpr float scale = 127.0f / 1.5f;
    for (int i = 0; i < N; ++i) {
        int v = static_cast<int>(std::llround(clampf(w[i], -1.5f, 1.5f) * scale));
        q[i] = static_cast<int8_t>(std::max(-127, std::min(127, v)));
    }
    return q;
}

template <int N>
std::array<float, N> dequantize_genome(const std::array<int8_t, N>& q) {
    std::array<float, N> w{};
    constexpr float inv_scale = 1.5f / 127.0f;
    for (int i = 0; i < N; ++i) w[i] = static_cast<float>(q[i]) * inv_scale;
    return w;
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

// Minimal JSON array parser for reading champion_genome.json -> genome_floats
bool load_v1_champion_genome(const std::string& path, std::array<float, V1_W_COUNT>& out) {
    std::ifstream ifs(path);
    if (!ifs) return false;
    std::string content((std::istreambuf_iterator<char>(ifs)), std::istreambuf_iterator<char>());
    size_t pos = content.find("\"genome_floats\"");
    if (pos == std::string::npos) return false;
    pos = content.find('[', pos);
    if (pos == std::string::npos) return false;
    ++pos;
    int idx = 0;
    while (idx < V1_W_COUNT && pos < content.size()) {
        while (pos < content.size() && (std::isspace(static_cast<unsigned char>(content[pos])) || content[pos] == ',')) ++pos;
        if (pos >= content.size() || content[pos] == ']') break;
        char* endp = nullptr;
        float val = std::strtof(content.c_str() + pos, &endp);
        if (endp == content.c_str() + pos) return false;
        out[idx++] = val;
        pos = static_cast<size_t>(endp - content.c_str());
    }
    return idx == V1_W_COUNT;
}

// ============================================================================
// Zobrist Tables & Perft-Verified Chess Core
// ============================================================================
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

struct Move {
    uint8_t from = 0, to = 0, promo = 0, flags = 0; // 1=ep,2=castle,4=cap,8=dp
};
struct Undo {
    int8_t captured = 0;
    uint8_t castle = 0;
    int8_t ep_sq = -1;
    uint16_t halfmove = 0;
    uint64_t hash = 0;
    int8_t wking = 60, bking = 4;
};
struct MoveList {
    Move m[256];
    int n = 0;
    inline void push(int f, int t, int p = 0, int fl = 0) {
        m[n++] = {static_cast<uint8_t>(f), static_cast<uint8_t>(t),
                  static_cast<uint8_t>(p), static_cast<uint8_t>(fl)};
    }
};

struct Position {
    int8_t b[64]{};
    int8_t stm = 1;
    uint8_t castle = 0;
    int8_t ep_sq = -1;
    uint16_t halfmove = 0;
    int8_t wking = 60, bking = 4;
    uint64_t hash = 0;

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
                        ? static_cast<int8_t>((8 - (es[1] - '0')) * 8 + (es[0] - 'a'))
                        : -1;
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
        static constexpr int NDR[8] = {-2,-2,-1,-1,1,1,2,2}, NDC[8] = {-1,1,-2,2,-2,2,-1,1};
        int kn = 2 * by_side;
        for (int i = 0; i < 8; ++i) {
            int nr = r + NDR[i], nc = c + NDC[i];
            if ((unsigned)nr < 8u && (unsigned)nc < 8u && b[nr * 8 + nc] == kn) return true;
        }
        static constexpr int KDR[8] = {-1,-1,-1,0,0,1,1,1}, KDC[8] = {-1,0,1,-1,1,-1,0,1};
        int kg = 6 * by_side;
        for (int i = 0; i < 8; ++i) {
            int nr = r + KDR[i], nc = c + KDC[i];
            if ((unsigned)nr < 8u && (unsigned)nc < 8u && b[nr * 8 + nc] == kg) return true;
        }
        static constexpr int ODR[4] = {-1,1,0,0}, ODC[4] = {0,0,-1,1};
        int rk = 4 * by_side, qn = 5 * by_side;
        for (int d = 0; d < 4; ++d) {
            int nr = r + ODR[d], nc = c + ODC[d];
            while ((unsigned)nr < 8u && (unsigned)nc < 8u) {
                int p = b[nr * 8 + nc];
                if (p) { if (p == rk || p == qn) return true; break; }
                nr += ODR[d]; nc += ODC[d];
            }
        }
        static constexpr int DDR[4] = {-1,-1,1,1}, DDC[4] = {-1,1,-1,1};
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
        hash ^= Z.ep_file[(ep_sq >= 0) ? (ep_sq & 7) : 8];
        hash ^= Z.castle[castle & 15];
        ep_sq = -1;
        hash ^= Z.piece[p + 6][m.from];
        b[m.from] = 0;
        if (m.flags & 1) {
            int csq = (stm == 1) ? (m.to + 8) : (m.to - 8);
            u.captured = b[csq];
            hash ^= Z.piece[b[csq] + 6][csq];
            b[csq] = 0;
        } else if (cap) {
            hash ^= Z.piece[cap + 6][m.to];
        }
        int placed = m.promo ? (m.promo * stm) : p;
        b[m.to] = static_cast<int8_t>(placed);
        hash ^= Z.piece[placed + 6][m.to];
        if (p == WK) wking = static_cast<int8_t>(m.to);
        else if (p == BK) bking = static_cast<int8_t>(m.to);
        if (m.flags & 2) {
            if (m.to == 62) { hash ^= Z.piece[WR+6][63] ^ Z.piece[WR+6][61]; b[63]=0; b[61]=WR; }
            else if (m.to == 58) { hash ^= Z.piece[WR+6][56] ^ Z.piece[WR+6][59]; b[56]=0; b[59]=WR; }
            else if (m.to == 6) { hash ^= Z.piece[BR+6][7] ^ Z.piece[BR+6][5]; b[7]=0; b[5]=BR; }
            else if (m.to == 2) { hash ^= Z.piece[BR+6][0] ^ Z.piece[BR+6][3]; b[0]=0; b[3]=BR; }
        }
        if (m.flags & 8) ep_sq = static_cast<int8_t>((m.from + m.to) >> 1);
        if (m.from==60 || m.to==60) castle &= ~(CR_WK|CR_WQ);
        if (m.from==63 || m.to==63) castle &= ~CR_WK;
        if (m.from==56 || m.to==56) castle &= ~CR_WQ;
        if (m.from==4  || m.to==4)  castle &= ~(CR_BK|CR_BQ);
        if (m.from==7  || m.to==7)  castle &= ~CR_BK;
        if (m.from==0  || m.to==0)  castle &= ~CR_BQ;
        halfmove = (std::abs(p)==1 || cap || (m.flags&1)) ? 0 : static_cast<uint16_t>(halfmove+1);
        stm = static_cast<int8_t>(-stm);
        hash ^= Z.side ^ Z.castle[castle & 15] ^ Z.ep_file[(ep_sq >= 0) ? (ep_sq & 7) : 8];
        return u;
    }

    void unmake_move(const Move& m, const Undo& u) {
        stm = static_cast<int8_t>(-stm);
        int p = m.promo ? (1 * stm) : b[m.to];
        b[m.from] = static_cast<int8_t>(p);
        if (m.flags & 1) {
            b[m.to] = 0;
            b[(stm == 1) ? (m.to + 8) : (m.to - 8)] = u.captured;
        } else {
            b[m.to] = u.captured;
        }
        if (m.flags & 2) {
            if (m.to == 62) { b[63]=WR; b[61]=0; }
            else if (m.to == 58) { b[56]=WR; b[59]=0; }
            else if (m.to == 6) { b[7]=BR; b[5]=0; }
            else if (m.to == 2) { b[0]=BR; b[3]=0; }
        }
        castle = u.castle; ep_sq = u.ep_sq; halfmove = u.halfmove;
        hash = u.hash; wking = u.wking; bking = u.bking;
    }

    void gen_pseudo(MoveList& ml) const {
        ml.n = 0;
        int side = stm;
        static constexpr int NDR[8]={-2,-2,-1,-1,1,1,2,2}, NDC[8]={-1,1,-2,2,-2,2,-1,1};
        static constexpr int KDR[8]={-1,-1,-1,0,0,1,1,1}, KDC[8]={-1,0,1,-1,1,-1,0,1};
        static constexpr int DR[8]={-1,1,0,0,-1,-1,1,1}, DC[8]={0,0,-1,1,-1,1,-1,1};
        for (int sq = 0; sq < 64; ++sq) {
            int p = b[sq];
            if (!p || (p > 0 ? 1 : -1) != side) continue;
            int ap = std::abs(p), r = sq >> 3, c = sq & 7;
            if (ap == 1) {
                int dir = (side == 1) ? -1 : 1;
                int start_r = (side == 1) ? 6 : 1;
                int promo_r = (side == 1) ? 0 : 7;
                int nr = r + dir;
                if ((unsigned)nr < 8u) {
                    int to1 = nr * 8 + c;
                    if (!b[to1]) {
                        if (nr == promo_r) {
                            ml.push(sq,to1,5,0); ml.push(sq,to1,4,0); ml.push(sq,to1,3,0); ml.push(sq,to1,2,0);
                        } else {
                            ml.push(sq,to1,0,0);
                            if (r == start_r && !b[(r+2*dir)*8+c]) ml.push(sq,(r+2*dir)*8+c,0,8);
                        }
                    }
                    for (int dc = -1; dc <= 1; dc += 2) {
                        int nc = c + dc;
                        if ((unsigned)nc < 8u) {
                            int to = nr * 8 + nc, tp = b[to];
                            if (tp && (tp > 0 ? 1 : -1) == -side) {
                                if (nr == promo_r) {
                                    ml.push(sq,to,5,4); ml.push(sq,to,4,4); ml.push(sq,to,3,4); ml.push(sq,to,2,4);
                                } else ml.push(sq,to,0,4);
                            } else if (to == ep_sq) ml.push(sq,to,0,5);
                        }
                    }
                }
            } else if (ap == 2) {
                for (int i = 0; i < 8; ++i) {
                    int nr = r + NDR[i], nc = c + NDC[i];
                    if ((unsigned)nr < 8u && (unsigned)nc < 8u) {
                        int to = nr*8+nc, tp = b[to];
                        if (!tp) ml.push(sq,to,0,0);
                        else if ((tp>0?1:-1)==-side) ml.push(sq,to,0,4);
                    }
                }
            } else if (ap == 3 || ap == 4 || ap == 5) {
                int d0 = (ap == 3) ? 4 : 0, d1 = (ap == 4) ? 4 : 8;
                for (int d = d0; d < d1; ++d) {
                    int nr = r + DR[d], nc = c + DC[d];
                    while ((unsigned)nr < 8u && (unsigned)nc < 8u) {
                        int to = nr*8+nc, tp = b[to];
                        if (!tp) ml.push(sq,to,0,0);
                        else { if ((tp>0?1:-1)==-side) ml.push(sq,to,0,4); break; }
                        nr += DR[d]; nc += DC[d];
                    }
                }
            } else {
                for (int i = 0; i < 8; ++i) {
                    int nr = r + KDR[i], nc = c + KDC[i];
                    if ((unsigned)nr < 8u && (unsigned)nc < 8u) {
                        int to = nr*8+nc, tp = b[to];
                        if (!tp) ml.push(sq,to,0,0);
                        else if ((tp>0?1:-1)==-side) ml.push(sq,to,0,4);
                    }
                }
                if (side == 1 && sq == 60 && !is_attacked(60, -1)) {
                    if ((castle&CR_WK) && !b[61] && !b[62] && b[63]==WR && !is_attacked(61,-1) && !is_attacked(62,-1))
                        ml.push(60,62,0,2);
                    if ((castle&CR_WQ) && !b[59] && !b[58] && !b[57] && b[56]==WR && !is_attacked(59,-1) && !is_attacked(58,-1))
                        ml.push(60,58,0,2);
                } else if (side == -1 && sq == 4 && !is_attacked(4, 1)) {
                    if ((castle&CR_BK) && !b[5] && !b[6] && b[7]==BR && !is_attacked(5,1) && !is_attacked(6,1))
                        ml.push(4,6,0,2);
                    if ((castle&CR_BQ) && !b[3] && !b[2] && !b[1] && b[0]==BR && !is_attacked(3,1) && !is_attacked(2,1))
                        ml.push(4,2,0,2);
                }
            }
        }
    }

    int gen_legal(MoveList& legal) {
        MoveList pseudo;
        gen_pseudo(pseudo);
        legal.n = 0;
        int side = stm;
        for (int i = 0; i < pseudo.n; ++i) {
            Undo u = make_move(pseudo.m[i]);
            if (!in_check(side)) legal.m[legal.n++] = pseudo.m[i];
            unmake_move(pseudo.m[i], u);
        }
        return legal.n;
    }

    int count_legal() {
        MoveList pseudo;
        gen_pseudo(pseudo);
        int cnt = 0, side = stm;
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
            if (ap == 1 || ap == 4 || ap == 5) return false;
            if (ap == 2 || ap == 3) { if (++minors >= 2) return false; }
        }
        return true;
    }
};

uint64_t perft(Position& pos, int depth) {
    if (depth == 0) return 1ULL;
    MoveList legal;
    pos.gen_legal(legal);
    if (depth == 1) return static_cast<uint64_t>(legal.n);
    uint64_t nodes = 0;
    for (int i = 0; i < legal.n; ++i) {
        Undo u = pos.make_move(legal.m[i]);
        nodes += perft(pos, depth - 1);
        pos.unmake_move(legal.m[i], u);
    }
    return nodes;
}

bool verify_perft(std::string& report) {
    std::ostringstream oss;
    bool ok = true;
    Position start = Position::startpos();
    const uint64_t es[4] = {20, 400, 8902, 197281};
    oss << "Startpos:";
    for (int d = 1; d <= 4; ++d) {
        uint64_t g = perft(start, d);
        oss << " d" << d << "=" << g;
        if (g != es[d - 1]) { oss << "(FAIL)"; ok = false; }
    }
    Position kiwi = Position::from_fen("r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1");
    const uint64_t ek[3] = {48, 2039, 97862};
    oss << " | Kiwipete:";
    for (int d = 1; d <= 3; ++d) {
        uint64_t g = perft(kiwi, d);
        oss << " d" << d << "=" << g;
        if (g != ek[d - 1]) { oss << "(FAIL)"; ok = false; }
    }
    report = oss.str();
    return ok;
}

inline int count_legal_for_side(Position pos, int side) {
    if (pos.stm != side) { pos.stm = static_cast<int8_t>(side); pos.ep_sq = -1; }
    return pos.count_legal();
}

inline bool is_repetition(const uint64_t* hist, int len) {
    if (len < 5) return false;
    uint64_t cur = hist[len - 1];
    int cnt = 1;
    for (int i = len - 3; i >= 0; i -= 2) {
        if (hist[i] == cur && ++cnt >= 3) return true;
    }
    return false;
}

int material_balance_for_side(const int8_t b[64], int side) {
    static constexpr int VAL[7] = {0, 1, 3, 3, 5, 9, 0};
    int s = 0;
    for (int sq = 0; sq < 64; ++sq) {
        int p = b[sq];
        if (!p) continue;
        int ap = std::abs(p);
        s += (p > 0 ? 1 : -1) * VAL[ap];
    }
    return side * s;
}

int count_piece_type(const int8_t b[64], int piece) {
    int c = 0;
    for (int sq = 0; sq < 64; ++sq) if (b[sq] == piece) ++c;
    return c;
}

// ============================================================================
// PGN Parser for classic_masterpieces.pgn (SAN -> legal Move matching)
// ============================================================================
struct ParsedGame {
    std::string event;
    std::string white;
    std::string black;
    std::string result;
    std::vector<Move> moves;
};

bool match_san_move(Position& pos, const std::string& raw_san, Move& out_mv) {
    std::string s;
    for (char ch : raw_san) {
        if (ch == '+' || ch == '#' || ch == '!' || ch == '?') continue;
        s.push_back(ch);
    }
    if (s.empty()) return false;
    MoveList legal;
    pos.gen_legal(legal);

    if (s == "O-O" || s == "0-0") {
        int tsq = (pos.stm == 1) ? 62 : 6;
        for (int i = 0; i < legal.n; ++i) {
            if ((legal.m[i].flags & 2) && legal.m[i].to == tsq) { out_mv = legal.m[i]; return true; }
        }
        return false;
    }
    if (s == "O-O-O" || s == "0-0-0") {
        int tsq = (pos.stm == 1) ? 58 : 2;
        for (int i = 0; i < legal.n; ++i) {
            if ((legal.m[i].flags & 2) && legal.m[i].to == tsq) { out_mv = legal.m[i]; return true; }
        }
        return false;
    }

    int promo = 0;
    size_t eq = s.find('=');
    if (eq != std::string::npos && eq + 1 < s.size()) {
        char pc = s[eq + 1];
        if (pc == 'Q') promo = 5;
        else if (pc == 'R') promo = 4;
        else if (pc == 'B') promo = 3;
        else if (pc == 'N') promo = 2;
        s = s.substr(0, eq);
    }

    int pt = 1;
    size_t idx = 0;
    if (!s.empty() && (s[0] == 'N' || s[0] == 'B' || s[0] == 'R' || s[0] == 'Q' || s[0] == 'K')) {
        switch (s[0]) {
            case 'N': pt = 2; break; case 'B': pt = 3; break;
            case 'R': pt = 4; break; case 'Q': pt = 5; break;
            case 'K': pt = 6; break;
        }
        idx = 1;
    }

    // Strip 'x'
    std::string rest;
    for (size_t i = idx; i < s.size(); ++i) if (s[i] != 'x') rest.push_back(s[i]);
    if (rest.size() < 2) return false;
    char tc = rest[rest.size() - 2];
    char tr = rest[rest.size() - 1];
    if (tc < 'a' || tc > 'h' || tr < '1' || tr > '8') return false;
    int to_sq = (8 - (tr - '0')) * 8 + (tc - 'a');
    std::string dis = rest.substr(0, rest.size() - 2);
    int dis_f = -1, dis_r = -1;
    for (char ch : dis) {
        if (ch >= 'a' && ch <= 'h') dis_f = ch - 'a';
        else if (ch >= '1' && ch <= '8') dis_r = 8 - (ch - '0');
    }

    for (int i = 0; i < legal.n; ++i) {
        const Move& m = legal.m[i];
        int p = std::abs(pos.b[m.from]);
        if (p != pt || m.to != to_sq || m.promo != promo) continue;
        if (dis_f >= 0 && (m.from & 7) != dis_f) continue;
        if (dis_r >= 0 && (m.from >> 3) != dis_r) continue;
        out_mv = m;
        return true;
    }
    return false;
}

std::vector<ParsedGame> parse_pgn_file(const std::string& path) {
    std::vector<ParsedGame> games;
    std::ifstream ifs(path);
    if (!ifs) return games;
    std::string line;
    ParsedGame cur;
    std::string movetext;
    bool in_game = false;

    auto flush = [&]() {
        if (!in_game || movetext.empty()) return;
        std::istringstream iss(movetext);
        std::string tok;
        Position pos = Position::startpos();
        cur.moves.clear();
        while (iss >> tok) {
            if (tok == "1-0" || tok == "0-1" || tok == "1/2-1/2" || tok == "*") break;
            // Strip move number prefix like "12." or "12..."
            size_t dot = tok.rfind('.');
            if (dot != std::string::npos) {
                if (dot + 1 >= tok.size()) continue;
                tok = tok.substr(dot + 1);
            }
            if (tok.empty()) continue;
            Move mv;
            if (!match_san_move(pos, tok, mv)) {
                break;
            }
            cur.moves.push_back(mv);
            pos.make_move(mv);
        }
        if (!cur.moves.empty()) games.push_back(cur);
        cur = ParsedGame{};
        movetext.clear();
        in_game = false;
    };

    while (std::getline(ifs, line)) {
        if (!line.empty() && line.back() == '\r') line.pop_back();
        if (!line.empty() && line[0] == '[') {
            if (!movetext.empty()) flush();
            in_game = true;
            auto get_val = [&](const std::string& tag) -> std::string {
                size_t q1 = line.find('"');
                size_t q2 = line.rfind('"');
                if (line.rfind("[" + tag + " ", 0) == 0 && q1 != std::string::npos && q2 > q1)
                    return line.substr(q1 + 1, q2 - q1 - 1);
                return "";
            };
            std::string v;
            if (!(v = get_val("Event")).empty()) cur.event = v;
            else if (!(v = get_val("White")).empty()) cur.white = v;
            else if (!(v = get_val("Black")).empty()) cur.black = v;
            else if (!(v = get_val("Result")).empty()) cur.result = v;
        } else if (!line.empty()) {
            in_game = true;
            movetext += line + " ";
        }
    }
    flush();
    return games;
}

// ============================================================================
// Stencil Tables (O(64) ray lines + knight/moore neighbors)
// ============================================================================
struct Line {
    uint8_t sq[8];
    uint8_t len;
};

struct StencilTables {
    uint8_t kn_nb[64][8], kn_cnt[64];
    uint8_t mo_nb[64][8], mo_cnt[64];
    Line ortho_lines[16];
    Line diag_lines[30];
    int n_ortho = 16;
    int n_diag = 0;

    StencilTables() {
        static constexpr int NDR[8]={-2,-2,-1,-1,1,1,2,2}, NDC[8]={-1,1,-2,2,-2,2,-1,1};
        static constexpr int KDR[8]={-1,-1,-1,0,0,1,1,1}, KDC[8]={-1,0,1,-1,1,-1,0,1};
        for (int sq = 0; sq < 64; ++sq) {
            int r = sq >> 3, c = sq & 7;
            uint8_t kc = 0;
            for (int i = 0; i < 8; ++i) {
                int nr = r + NDR[i], nc = c + NDC[i];
                if ((unsigned)nr < 8u && (unsigned)nc < 8u) kn_nb[sq][kc++] = static_cast<uint8_t>(nr*8+nc);
            }
            kn_cnt[sq] = kc;
            uint8_t mc = 0;
            for (int i = 0; i < 8; ++i) {
                int nr = r + KDR[i], nc = c + KDC[i];
                if ((unsigned)nr < 8u && (unsigned)nc < 8u) mo_nb[sq][mc++] = static_cast<uint8_t>(nr*8+nc);
            }
            mo_cnt[sq] = mc;
        }
        for (int r = 0; r < 8; ++r) {
            ortho_lines[r].len = 8;
            for (int c = 0; c < 8; ++c) ortho_lines[r].sq[c] = static_cast<uint8_t>(r*8+c);
        }
        for (int c = 0; c < 8; ++c) {
            ortho_lines[8+c].len = 8;
            for (int r = 0; r < 8; ++r) ortho_lines[8+c].sq[r] = static_cast<uint8_t>(r*8+c);
        }
        for (int k = -6; k <= 6; ++k) {
            Line ln{}; ln.len = 0;
            for (int r = 0; r < 8; ++r) {
                int c = r - k;
                if ((unsigned)c < 8u) ln.sq[ln.len++] = static_cast<uint8_t>(r*8+c);
            }
            if (ln.len >= 2) diag_lines[n_diag++] = ln;
        }
        for (int k = 1; k <= 13; ++k) {
            Line ln{}; ln.len = 0;
            for (int r = 0; r < 8; ++r) {
                int c = k - r;
                if ((unsigned)c < 8u) ln.sq[ln.len++] = static_cast<uint8_t>(r*8+c);
            }
            if (ln.len >= 2) diag_lines[n_diag++] = ln;
        }
    }
};
const StencilTables& stencils() { static const StencilTables t; return t; }

inline float local_deg(const int8_t cb[64], int sq) {
    int p = cb[sq];
    if (!p) return 0.0f;
    int sig = (p > 0) ? 1 : -1;
    int ap = (p < 0) ? -p : p;
    int r = sq >> 3, c = sq & 7, cnt = 0;
    const auto& ST = stencils();
    if (ap == 1) {
        int dir = (sig > 0) ? -1 : 1;
        int nr = r + dir;
        if ((unsigned)nr < 8u) {
            if (!cb[nr*8+c]) {
                ++cnt;
                if ((sig > 0 && r == 6) || (sig < 0 && r == 1)) {
                    int nr2 = r + 2*dir;
                    if ((unsigned)nr2 < 8u && !cb[nr2*8+c]) ++cnt;
                }
            }
            if (c > 0 && cb[nr*8+c-1]*sig < 0) ++cnt;
            if (c < 7 && cb[nr*8+c+1]*sig < 0) ++cnt;
        }
    } else if (ap == 2) {
        int n = ST.kn_cnt[sq];
        for (int i = 0; i < n; ++i) if (cb[ST.kn_nb[sq][i]]*sig <= 0) ++cnt;
    } else if (ap == 6) {
        int n = ST.mo_cnt[sq];
        for (int i = 0; i < n; ++i) if (cb[ST.mo_nb[sq][i]]*sig <= 0) ++cnt;
    } else {
        static constexpr int DR[8]={-1,1,0,0,-1,-1,1,1}, DC[8]={0,0,-1,1,-1,1,-1,1};
        int d0 = (ap == 3) ? 4 : 0, d1 = (ap == 4) ? 4 : 8;
        for (int d = d0; d < d1; ++d) {
            int nr = r + DR[d], nc = c + DC[d];
            while ((unsigned)nr < 8u && (unsigned)nc < 8u) {
                int np = cb[nr*8+nc];
                if (!np) ++cnt;
                else { if (np*sig < 0) ++cnt; break; }
                nr += DR[d]; nc += DC[d];
            }
        }
    }
    return static_cast<float>(cnt) * 0.125f;
}

// ============================================================================
// Persistent Field Buffer & Exact Z2 Involution Pi_Z2
// ============================================================================
struct alignas(32) FieldState {
    __m256 v[64];
    bool valid = false;

    void clear() {
        const __m256 z = _mm256_setzero_ps();
        for (int i = 0; i < 64; ++i) v[i] = z;
        valid = false;
    }
};

// Exact Z2 rank-flip + color-flip involution: Pi_Z2^2 == I
// Matches Seed symmetry identically:
//   ch0 (charge)   -> -ch0
//   ch1 (king id)  -> -ch1
//   ch2 (own deg)  <-> ch3 (opp deg)
//   ch4..ch7       -> preserved
inline void pi_z2_flip(const FieldState& src, FieldState& dst) {
    alignas(32) float tmp[8];
    alignas(32) float out[8];
    for (int r = 0; r < 8; ++r) {
        int sr = (7 - r) * 8;
        int dr = r * 8;
        for (int c = 0; c < 8; ++c) {
            _mm256_store_ps(tmp, src.v[sr + c]);
            out[0] = -tmp[0];
            out[1] = -tmp[1];
            out[2] = tmp[3];
            out[3] = tmp[2];
            out[4] = tmp[4];
            out[5] = tmp[5];
            out[6] = tmp[6];
            out[7] = tmp[7];
            dst.v[dr + c] = _mm256_load_ps(out);
        }
    }
    dst.valid = src.valid;
}

// ============================================================================
// Unified 700-param Genome (exact v1 684p superset)
// ============================================================================
struct alignas(32) UnpackedGenomeV2 {
    __m256 W1_lo[32];
    __m256 W1_hi[32];
    __m256 B1_lo, B1_hi;
    __m256 W2[16];
    __m256 B2;
    float g_type[7];
    float U[12];
    __m256 U_lin;
    float u_pos[4];
    float leak_base;
    float xray;
    float leak_vec[8];
    __m256 keep_vec;
    float beta_mem;
    float w_tear;
    float w_csd;
    float w_wall_ray;
    float w_wall_pawn;
    float w_wall_err;
    float w_wall_king_corner;
    float w_mem_damp;
    bool is_v1 = false;

    void unpack_v2(const std::array<float, W_COUNT>& w) {
        is_v1 = false;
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
        leak_base = 0.08f + 0.35f * fast_sigmoid(2.0f * w[682]);
        xray = 0.10f + 0.40f * fast_sigmoid(2.0f * w[683]);
        alignas(32) float kv[8];
        for (int ch = 0; ch < 8; ++ch) {
            leak_vec[ch] = clampf(leak_base + 0.25f * std::tanh(w[684 + ch]), 0.01f, 0.55f);
            kv[ch] = 1.0f - leak_vec[ch];
        }
        keep_vec = _mm256_load_ps(kv);
        beta_mem = 0.05f + 0.65f * fast_sigmoid(2.0f * w[692]);
        w_tear = 0.5f * softplus(w[693]);
        w_csd = 2.0f * softplus(w[694]);
        w_wall_ray = 0.6f * fast_sigmoid(2.0f * w[695]);
        w_wall_pawn = 0.6f * fast_sigmoid(2.0f * w[696]);
        w_wall_err = 0.4f * softplus(w[697]);
        w_wall_king_corner = 0.5f * fast_sigmoid(2.0f * w[698]);
        w_mem_damp = 0.5f * fast_sigmoid(2.0f * w[699]);
    }

    void unpack_v1(const std::array<float, V1_W_COUNT>& w) {
        is_v1 = true;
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
        leak_base = 0.08f + 0.35f * fast_sigmoid(2.0f * w[682]);
        xray = 0.10f + 0.40f * fast_sigmoid(2.0f * w[683]);
        for (int ch = 0; ch < 8; ++ch) leak_vec[ch] = leak_base;
        keep_vec = _mm256_set1_ps(1.0f - leak_base);
        beta_mem = 0.0f;
        w_tear = 0.0f;
        w_csd = 0.0f;
        w_wall_ray = 0.0f;
        w_wall_pawn = 0.0f;
        w_wall_err = 0.0f;
        w_wall_king_corner = 0.0f;
        w_mem_damp = 0.0f;
    }
};

struct EvalCfg {
    bool use_memory = true;
    bool use_wall_reflect = true;
    bool use_dual_leak = true;
    bool use_tear = true;
    bool use_csd = true;
};

struct FieldEvalResult {
    float trauma = 0.0f;       // pure field + wall trauma
    float total_score = 0.0f;  // trauma + w_tear * tissue_tear + w_csd * rho
    float coh_residual = 0.0f;
    float rho = 0.0f;
    float drift = 0.0f;
    float spatial_var = 0.0f;
    float center_norm = 0.0f;
    float corner_norm = 0.0f;
    float tissue_tear = 0.0f;
    float wall_backpressure = 0.0f;
    float wall_trauma_term = 0.0f;
    float local_curl = 0.0f;
};

// Pure-field evaluator supporting:
//   - Optional persistent memory warm-start (mem_same_frame already in `persp` frame!)
//   - Optional reflective wall-impedance back-pressure (off-board rays, locked pawns, corners)
//   - Optional dual-regime per-channel leak vector
//   - Exact scalar diagnostics (rho, tissue_tear, wall_backpressure, local_curl, drift)
FieldEvalResult eval_field_v2(const int8_t b[64], int persp, const UnpackedGenomeV2& ug,
                              const EvalCfg& cfg,
                              const FieldState* mem_same_frame = nullptr,
                              FieldState* out_field = nullptr,
                              int K = DEFAULT_K,
                              bool full_diag = false,
                              bool need_rho = true) {
    const auto& ST = stencils();
    int8_t cb[64], ap_arr[64], sig_arr[64];
    uint8_t locked_pawn[64];
    float g_arr[64], ortho_w[64], diag_w[64], decay[64];

    if (persp == 1) {
        std::memcpy(cb, b, 64);
    } else {
        for (int r = 0; r < 8; ++r) {
            int sr = (7 - r) * 8, dr = r * 8;
            for (int c = 0; c < 8; ++c) cb[dr + c] = static_cast<int8_t>(-b[sr + c]);
        }
    }

    const __m256 zero = _mm256_setzero_ps();
    alignas(32) __m256 vbuf[2][64];
    alignas(32) __m256 Rarr[64];
    alignas(32) __m256 v6[64];
    float wall_p[64]{};
    __m256* vcur = vbuf[0];
    __m256* vnxt = vbuf[1];

    const bool do_mem = cfg.use_memory && mem_same_frame && mem_same_frame->valid && (ug.beta_mem > 0.0f);
    const bool do_wall = cfg.use_wall_reflect && (ug.w_wall_ray > 0.0f || ug.w_wall_pawn > 0.0f || ug.w_wall_king_corner > 0.0f);
    const float beta = do_mem ? ug.beta_mem : 0.0f;
    const float seed_w = 1.0f - beta;
    const float mem_w = beta * (1.0f - ug.w_mem_damp);
    const __m256 v_seed_w = _mm256_set1_ps(seed_w);
    const __m256 v_mem_w = _mm256_set1_ps(mem_w);
    const float xray = ug.xray;

    for (int sq = 0; sq < 64; ++sq) {
        int p = cb[sq];
        int sig = (p > 0) ? 1 : (p < 0 ? -1 : 0);
        int ap = (p < 0) ? -p : p;
        float g = ap ? ug.g_type[ap] : 0.0f;
        ap_arr[sq] = static_cast<int8_t>(ap);
        sig_arr[sq] = static_cast<int8_t>(sig);
        g_arr[sq] = g;
        ortho_w[sq] = (ap == 4 || ap == 5) ? 1.0f : 0.22f;
        diag_w[sq]  = (ap == 3 || ap == 5) ? 1.0f : 0.22f;
        decay[sq]   = ap ? xray : 1.0f;

        // Detect locked pawn ram (enemy pawn directly ahead blocking advance)
        int r = sq >> 3, c = sq & 7;
        uint8_t lp = 0;
        if (ap == 1) {
            if (sig > 0 && r > 0 && cb[(r - 1) * 8 + c] == -1) lp = 1;
            else if (sig < 0 && r < 7 && cb[(r + 1) * 8 + c] == 1) lp = 1;
        }
        locked_pawn[sq] = lp;

        __m256 seed = zero;
        if (ap) {
            float ld = local_deg(cb, sq) * 0.35f;
            seed = _mm256_setr_ps(
                sig * g * 0.5f,
                (ap == 6) ? (sig > 0 ? -1.0f : 1.0f) : 0.0f,
                (sig > 0) ? ld : 0.0f,
                (sig < 0) ? ld : 0.0f,
                0.0f, 0.0f, 0.0f, 0.0f
            );
        }
        if (do_mem) {
            vcur[sq] = _mm256_fmadd_ps(v_seed_w, seed, _mm256_mul_ps(v_mem_w, mem_same_frame->v[sq]));
        } else {
            vcur[sq] = seed;
        }
    }

    const __m256 keep_v = cfg.use_dual_leak ? ug.keep_vec : _mm256_set1_ps(1.0f - ug.leak_base);
    const __m256 c_022 = _mm256_set1_ps(0.22f);
    const __m256 c_018 = _mm256_set1_ps(0.18f);
    const __m256 c_050 = _mm256_set1_ps(0.5f);
    const __m256 c_035 = _mm256_set1_ps(0.35f);
    const __m256 c_min = _mm256_set1_ps(-2.5f);
    const __m256 c_max = _mm256_set1_ps(2.5f);
    const __m256 v_wray = _mm256_set1_ps(ug.w_wall_ray);
    const __m256 v_wpawn = _mm256_set1_ps(ug.w_wall_pawn);

    float diff1_sq = 0.0f, diff6_sq = 0.0f, last_diff_sq = 0.0f;

    auto sweep_line = [&](const Line& ln, const float* lw, bool record_wall) {
        int n = ln.len;
        // Forward pass
        __m256 acc = zero;
        for (int i = 0; i < n; ++i) {
            int s = ln.sq[i];
            Rarr[s] = _mm256_add_ps(Rarr[s], acc);
            if (do_wall && locked_pawn[s]) {
                __m256 refl = _mm256_mul_ps(v_wpawn, acc);
                Rarr[s] = _mm256_add_ps(Rarr[s], refl);
                if (i > 0) Rarr[ln.sq[i - 1]] = _mm256_add_ps(Rarr[ln.sq[i - 1]], _mm256_mul_ps(refl, _mm256_set1_ps(decay[s])));
                if (record_wall) wall_p[s] += vec_l2_avx2(refl);
            }
            acc = _mm256_fmadd_ps(vcur[s], _mm256_set1_ps(lw[s]),
                                  _mm256_mul_ps(acc, _mm256_set1_ps(decay[s])));
        }
        __m256 end_fwd = acc;

        // Backward pass
        acc = zero;
        for (int i = n - 1; i >= 0; --i) {
            int s = ln.sq[i];
            Rarr[s] = _mm256_add_ps(Rarr[s], acc);
            if (do_wall && locked_pawn[s]) {
                __m256 refl = _mm256_mul_ps(v_wpawn, acc);
                Rarr[s] = _mm256_add_ps(Rarr[s], refl);
                if (i + 1 < n) Rarr[ln.sq[i + 1]] = _mm256_add_ps(Rarr[ln.sq[i + 1]], _mm256_mul_ps(refl, _mm256_set1_ps(decay[s])));
                if (record_wall) wall_p[s] += vec_l2_avx2(refl);
            }
            acc = _mm256_fmadd_ps(vcur[s], _mm256_set1_ps(lw[s]),
                                  _mm256_mul_ps(acc, _mm256_set1_ps(decay[s])));
        }
        __m256 end_bwd = acc;

        // Symmetric off-board boundary wall reflection
        if (do_wall && ug.w_wall_ray > 0.0f) {
            __m256 echo_b = _mm256_mul_ps(v_wray, end_fwd);
            for (int i = n - 1; i >= 0; --i) {
                int s = ln.sq[i];
                Rarr[s] = _mm256_add_ps(Rarr[s], echo_b);
                if (record_wall) wall_p[s] += vec_l2_avx2(echo_b);
                echo_b = _mm256_mul_ps(echo_b, _mm256_set1_ps(decay[s] * 0.65f));
            }
            __m256 echo_f = _mm256_mul_ps(v_wray, end_bwd);
            for (int i = 0; i < n; ++i) {
                int s = ln.sq[i];
                Rarr[s] = _mm256_add_ps(Rarr[s], echo_f);
                if (record_wall) wall_p[s] += vec_l2_avx2(echo_f);
                echo_f = _mm256_mul_ps(echo_f, _mm256_set1_ps(decay[s] * 0.65f));
            }
        }
    };

    for (int t = 0; t < K; ++t) {
        const bool record_wall = (t == K - 1);
        for (int sq = 0; sq < 64; ++sq) Rarr[sq] = zero;
        if (record_wall) std::memset(wall_p, 0, sizeof(wall_p));

        for (int li = 0; li < ST.n_ortho; ++li) sweep_line(ST.ortho_lines[li], ortho_w, record_wall);
        for (int li = 0; li < ST.n_diag; ++li)  sweep_line(ST.diag_lines[li], diag_w, record_wall);

        __m256 diff_acc = zero;
        const bool need_diff = full_diag || (need_rho && (t == 0 || t == 5)) || (t == K - 1);

        for (int sq = 0; sq < 64; ++sq) {
            int r = sq >> 3, c = sq & 7;
            __m256 Sv = vcur[sq];
            __m256 Av = zero;
            if (r < 7) {
                int rr = (r + 1) * 8;
                if (c > 0 && cb[rr + c - 1] == 1) Av = _mm256_fmadd_ps(_mm256_set1_ps(1.1f), vcur[rr + c - 1], Av);
                if (c < 7 && cb[rr + c + 1] == 1) Av = _mm256_fmadd_ps(_mm256_set1_ps(1.1f), vcur[rr + c + 1], Av);
            }
            if (r > 0) {
                int rr = (r - 1) * 8;
                if (c > 0 && cb[rr + c - 1] == -1) Av = _mm256_fmadd_ps(_mm256_set1_ps(1.1f), vcur[rr + c - 1], Av);
                if (c < 7 && cb[rr + c + 1] == -1) Av = _mm256_fmadd_ps(_mm256_set1_ps(1.1f), vcur[rr + c + 1], Av);
            }
            int kn = ST.kn_cnt[sq];
            for (int i = 0; i < kn; ++i) {
                int nsq = ST.kn_nb[sq][i];
                float w = (ap_arr[nsq] == 2) ? 1.0f : 0.10f;
                Av = _mm256_fmadd_ps(_mm256_set1_ps(w), vcur[nsq], Av);
            }
            int mn = ST.mo_cnt[sq];
            for (int i = 0; i < mn; ++i) {
                int nsq = ST.mo_nb[sq][i];
                float w = (ap_arr[nsq] == 6) ? 0.9f : 0.14f;
                Av = _mm256_fmadd_ps(_mm256_set1_ps(w), vcur[nsq], Av);
            }
            // Reflective off-board corner/rim impedance for knights & kings
            int ap = ap_arr[sq];
            if (do_wall && ug.w_wall_king_corner > 0.0f) {
                float kn_miss = (ap == 2 ? 1.0f : 0.05f) * static_cast<float>(8 - kn) * 0.125f;
                float mo_miss = (ap == 6 ? 0.9f : 0.07f) * static_cast<float>(8 - mn) * 0.125f;
                float refl_loc = ug.w_wall_king_corner * (kn_miss + mo_miss);
                if (refl_loc > 0.0f) {
                    Av = _mm256_fmadd_ps(_mm256_set1_ps(refl_loc), Sv, Av);
                    if (record_wall) wall_p[sq] += refl_loc * vec_l2_avx2(Sv);
                }
            }

            Av = _mm256_mul_ps(Av, c_022);
            __m256 Rv = _mm256_mul_ps(Rarr[sq], c_018);

            // Reflective rank-gradient boundary instead of zero-padding when do_wall
            __m256 v_up = (r > 0) ? vcur[sq - 8] : (do_wall ? _mm256_mul_ps(v_wray, Sv) : zero);
            __m256 v_dn = (r < 7) ? vcur[sq + 8] : (do_wall ? _mm256_mul_ps(v_wray, Sv) : zero);
            __m256 Cv = _mm256_fmadd_ps(c_050, _mm256_sub_ps(_mm256_add_ps(Av, Rv), Sv),
                                        _mm256_mul_ps(c_035, _mm256_sub_ps(v_up, v_dn)));

            alignas(32) float in[32];
            _mm256_store_ps(in, Sv);
            _mm256_store_ps(in + 8, Av);
            _mm256_store_ps(in + 16, Rv);
            _mm256_store_ps(in + 24, Cv);

            __m256 h0 = ug.B1_lo;
            __m256 h1 = ug.B1_hi;
            for (int i = 0; i < 32; ++i) {
                __m256 xi = _mm256_set1_ps(in[i]);
                h0 = _mm256_fmadd_ps(xi, ug.W1_lo[i], h0);
                h1 = _mm256_fmadd_ps(xi, ug.W1_hi[i], h1);
            }
            h0 = _mm256_max_ps(h0, zero);
            h1 = _mm256_max_ps(h1, zero);

            alignas(32) float ha[16];
            _mm256_store_ps(ha, h0);
            _mm256_store_ps(ha + 8, h1);
            __m256 outp = ug.B2;
            for (int h = 0; h < 16; ++h) {
                outp = _mm256_fmadd_ps(_mm256_set1_ps(ha[h]), ug.W2[h], outp);
            }

            __m256 dv = _mm256_mul_ps(c_035, fast_tanh_avx2(outp));
            __m256 nv = _mm256_max_ps(c_min, _mm256_min_ps(c_max, _mm256_fmadd_ps(keep_v, Sv, dv)));

            if (ap) {
                alignas(32) float tmp[8];
                _mm256_store_ps(tmp, nv);
                int sig = sig_arr[sq];
                if (ap == 6) tmp[1] = (sig > 0) ? -1.0f : 1.0f;
                tmp[0] = 0.5f * tmp[0] + 0.5f * sig * g_arr[sq] * 0.5f;
                nv = _mm256_load_ps(tmp);
            }
            vnxt[sq] = nv;
            if (need_diff) {
                __m256 d = _mm256_sub_ps(nv, Sv);
                diff_acc = _mm256_fmadd_ps(d, d, diff_acc);
            }
        }
        float step_diff_sq = need_diff ? hsum_avx2(diff_acc) : 0.0f;
        if (t == 0) diff1_sq = step_diff_sq;
        if (t == 5) {
            diff6_sq = step_diff_sq;
            if (full_diag) std::memcpy(v6, vnxt, sizeof(v6));
        }
        last_diff_sq = step_diff_sq;
        std::swap(vcur, vnxt);
    }

    if (out_field) {
        std::memcpy(out_field->v, vcur, sizeof(out_field->v));
        out_field->valid = true;
    }

    FieldEvalResult res;
    res.coh_residual = last_diff_sq * (1.0f / 64.0f);
    res.rho = (need_rho || full_diag) ? (std::sqrt(diff6_sq) / (std::sqrt(diff1_sq) + 1e-6f)) : 0.0f;

    __m256 lin_acc = zero;
    float extra_trauma = 0.0f;
    float wall_sum = 0.0f;
    float wall_err_sum = 0.0f;
    __m256 tear_acc = zero;

    for (int sq = 0; sq < 64; ++sq) {
        __m256 fv = vcur[sq];
        lin_acc = _mm256_fmadd_ps(ug.U_lin, fv, lin_acc);
        alignas(32) float f[8];
        _mm256_store_ps(f, fv);
        int sig = sig_arr[sq], ap = ap_arr[sq];
        float g = g_arr[sq];
        float f8 = (f[1] < -0.15f) ? std::fabs(f[1]) * std::max(0.0f, f[3] - 0.8f * f[2]) : 0.0f;
        float f9 = (f[1] >  0.15f) ? f[1] * f[2] : 0.0f;
        float f10 = (sig > 0 && ap != 6) ? g * std::max(0.0f, f[3] - 0.85f * f[2]) : 0.0f;
        float f11 = -static_cast<float>(sig) * g;
        extra_trauma += ug.u_pos[0]*f8 + ug.u_pos[1]*f9 + ug.u_pos[2]*f10 + ug.u_pos[3]*f11;

        wall_sum += wall_p[sq];
        if (do_wall && sig != 0) {
            wall_err_sum += static_cast<float>(sig) * g * wall_p[sq];
        }
        if (do_mem) {
            __m256 td = _mm256_sub_ps(fv, mem_same_frame->v[sq]);
            tear_acc = _mm256_fmadd_ps(td, td, tear_acc);
        }
    }

    res.wall_backpressure = wall_sum * (1.0f / 64.0f);
    res.wall_trauma_term = (do_wall ? ug.w_wall_err : 0.0f) * wall_err_sum;
    res.tissue_tear = do_mem ? (std::sqrt(hsum_avx2(tear_acc)) * 0.125f) : 0.0f;
    res.trauma = hsum_avx2(lin_acc) + extra_trauma + res.wall_trauma_term;

    float tear_pen = (cfg.use_tear && do_mem) ? (ug.w_tear * res.tissue_tear) : 0.0f;
    float csd_pen = (cfg.use_csd && (need_rho || full_diag)) ? (ug.w_csd * res.rho) : 0.0f;
    res.total_score = res.trauma + tear_pen + csd_pen;

    if (full_diag) {
        if (K >= CHECK_K) {
            __m256 dr_acc = zero, n6_acc = zero;
            for (int sq = 0; sq < 64; ++sq) {
                __m256 d = _mm256_sub_ps(vcur[sq], v6[sq]);
                dr_acc = _mm256_fmadd_ps(d, d, dr_acc);
                n6_acc = _mm256_fmadd_ps(v6[sq], v6[sq], n6_acc);
            }
            res.drift = std::sqrt(hsum_avx2(dr_acc)) / (std::sqrt(hsum_avx2(n6_acc)) + 1e-6f);
        }
        __m256 sum_v = zero;
        for (int sq = 0; sq < 64; ++sq) sum_v = _mm256_add_ps(sum_v, vcur[sq]);
        __m256 mean_v = _mm256_mul_ps(sum_v, _mm256_set1_ps(1.0f / 64.0f));
        __m256 var_acc = zero;
        for (int sq = 0; sq < 64; ++sq) {
            __m256 d = _mm256_sub_ps(vcur[sq], mean_v);
            var_acc = _mm256_fmadd_ps(d, d, var_acc);
        }
        res.spatial_var = hsum_avx2(var_acc) / (64.0f * 8.0f);

        static constexpr int CENTER[4] = {27, 28, 35, 36};
        static constexpr int CORNER[4] = {0, 7, 56, 63};
        float cn = 0.0f, kn = 0.0f;
        for (int i = 0; i < 4; ++i) {
            cn += vec_l2_avx2(vcur[CENTER[i]]);
            kn += vec_l2_avx2(vcur[CORNER[i]]);
        }
        res.center_norm = cn * 0.25f;
        res.corner_norm = kn * 0.25f;

        // Discrete 2D curl of (Fx, Fy) = (ch2 - ch3, ch0) over 7x7 interior plaquettes
        float Fx[64], Fy[64];
        alignas(32) float tmp[8];
        for (int sq = 0; sq < 64; ++sq) {
            _mm256_store_ps(tmp, vcur[sq]);
            Fx[sq] = tmp[2] - tmp[3];
            Fy[sq] = tmp[0];
        }
        float curl_sq = 0.0f;
        for (int r = 0; r < 7; ++r) {
            for (int c = 0; c < 7; ++c) {
                int s = r * 8 + c;
                float curl = (Fy[s + 1] - Fy[s]) - (Fx[s + 8] - Fx[s]);
                curl_sq += curl * curl;
            }
        }
        res.local_curl = std::sqrt(curl_sq / 49.0f);
    }
    return res;
}

// ============================================================================
// Move Selectors (STRICT NO-TREE 0-SEARCH + 1 Auxiliary 2-Ply Yardstick)
// ============================================================================
constexpr float MATE_VAL = 1e6f;

// CORE NO-TREE 0-SEARCH selector with cross-turn memory carry
Move pick_notree_v2(Position& pos, const UnpackedGenomeV2& ug, const EvalCfg& cfg,
                    const FieldState* prev_opp_frame, FieldState* out_committed_own_frame,
                    Rng* tie_rng = nullptr) {
    MoveList legal;
    pos.gen_legal(legal);
    int persp = pos.stm;

    FieldState mem_own;
    const FieldState* mem_ptr = nullptr;
    if (cfg.use_memory && prev_opp_frame && prev_opp_frame->valid && ug.beta_mem > 0.0f) {
        pi_z2_flip(*prev_opp_frame, mem_own);
        mem_ptr = &mem_own;
    }

    // Settle current position B_t in `persp`'s canonical frame
    FieldState parent_field;
    if (cfg.use_memory) {
        eval_field_v2(pos.b, persp, ug, cfg, mem_ptr, &parent_field, DEFAULT_K, false, false);
    }

    float best = std::numeric_limits<float>::infinity();
    Move best_mv = legal.m[0];
    FieldState best_child_field;
    best_child_field.clear();
    FieldState cur_child_field;
    int ties = 0;
    const bool need_rho = cfg.use_csd && (ug.w_csd > 0.0f);

    for (int i = 0; i < legal.n; ++i) {
        Undo u = pos.make_move(legal.m[i]);
        float s;
        bool terminal = false;
        if (pos.is_insufficient_material() || pos.halfmove >= 100) {
            s = 0.0f; terminal = true;
        } else if (pos.count_legal() == 0) {
            s = pos.in_check(pos.stm) ? -MATE_VAL : 0.0f; terminal = true;
        } else {
            FieldEvalResult r = eval_field_v2(
                pos.b, persp, ug, cfg,
                cfg.use_memory ? &parent_field : nullptr,
                out_committed_own_frame ? &cur_child_field : nullptr,
                DEFAULT_K, false, need_rho
            );
            s = r.total_score;
        }
        pos.unmake_move(legal.m[i], u);
        if (s < best - 1e-6f) {
            best = s; best_mv = legal.m[i]; ties = 1;
            if (out_committed_own_frame && !terminal) best_child_field = cur_child_field;
            else if (out_committed_own_frame) best_child_field.clear();
        } else if (tie_rng && std::fabs(s - best) <= 1e-6f && tie_rng->next_u32(++ties) == 0) {
            best_mv = legal.m[i];
            if (out_committed_own_frame && !terminal) best_child_field = cur_child_field;
            else if (out_committed_own_frame) best_child_field.clear();
        }
    }
    if (out_committed_own_frame) {
        *out_committed_own_frame = best_child_field;
    }
    return best_mv;
}

Move pick_v1_1ply(Position& pos, const UnpackedGenomeV2& v1ug, Rng* tie_rng = nullptr) {
    static constexpr EvalCfg V1_CFG{false, false, false, false, false};
    MoveList legal;
    pos.gen_legal(legal);
    int persp = pos.stm;
    float best = std::numeric_limits<float>::infinity();
    Move best_mv = legal.m[0];
    int ties = 0;
    for (int i = 0; i < legal.n; ++i) {
        Undo u = pos.make_move(legal.m[i]);
        float s;
        if (pos.is_insufficient_material() || pos.halfmove >= 100) s = 0.0f;
        else if (pos.count_legal() == 0) s = pos.in_check(pos.stm) ? -MATE_VAL : 0.0f;
        else s = eval_field_v2(pos.b, persp, v1ug, V1_CFG, nullptr, nullptr, DEFAULT_K, false, false).trauma;
        pos.unmake_move(legal.m[i], u);
        if (s < best - 1e-6f) { best = s; best_mv = legal.m[i]; ties = 1; }
        else if (tie_rng && std::fabs(s - best) <= 1e-6f && tie_rng->next_u32(++ties) == 0) best_mv = legal.m[i];
    }
    return best_mv;
}

// [OUTSIDE CORE FOCUS — AUXILIARY 2-PLY TREE YARDSTICK]
Move pick_v1_2ply_yardstick(Position& pos, const UnpackedGenomeV2& v1ug, Rng* tie_rng = nullptr) {
    static constexpr EvalCfg V1_CFG{false, false, false, false, false};
    MoveList legal;
    pos.gen_legal(legal);
    int persp = pos.stm;
    std::stable_sort(legal.m, legal.m + legal.n, [](const Move& a, const Move& b) {
        return ((a.flags & 4) != 0) > ((b.flags & 4) != 0);
    });
    float best = std::numeric_limits<float>::infinity();
    Move best_mv = legal.m[0];
    int ties = 0;
    for (int i = 0; i < legal.n; ++i) {
        Undo u1 = pos.make_move(legal.m[i]);
        float s;
        if (pos.is_insufficient_material() || pos.halfmove >= 100) s = 0.0f;
        else {
            MoveList opp;
            pos.gen_legal(opp);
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
                    else s2 = eval_field_v2(pos.b, persp, v1ug, V1_CFG, nullptr, nullptr, DEFAULT_K, false, false).trauma;
                    pos.unmake_move(opp.m[j], u2);
                    if (s2 > worst) {
                        worst = s2;
                        if (worst > best + 1e-6f) break;
                    }
                }
                s = worst;
            }
        }
        pos.unmake_move(legal.m[i], u1);
        if (s < best - 1e-6f) { best = s; best_mv = legal.m[i]; ties = 1; }
        else if (tie_rng && std::fabs(s - best) <= 1e-6f && tie_rng->next_u32(++ties) == 0) best_mv = legal.m[i];
    }
    return best_mv;
}

Move pick_pure_mobility_0tree(Position& pos, Rng* tie_rng = nullptr) {
    MoveList legal;
    pos.gen_legal(legal);
    int persp = pos.stm;
    float best = -std::numeric_limits<float>::infinity();
    Move best_mv = legal.m[0];
    int ties = 0;
    for (int i = 0; i < legal.n; ++i) {
        Undo u = pos.make_move(legal.m[i]);
        float s;
        if (pos.is_insufficient_material() || pos.halfmove >= 100) s = 0.0f;
        else {
            int opp_m = pos.count_legal();
            if (opp_m == 0) s = pos.in_check(pos.stm) ? MATE_VAL : 0.0f;
            else s = static_cast<float>(count_legal_for_side(pos, persp) - opp_m);
        }
        pos.unmake_move(legal.m[i], u);
        if (s > best + 1e-6f) { best = s; best_mv = legal.m[i]; ties = 1; }
        else if (tie_rng && std::fabs(s - best) <= 1e-6f && tie_rng->next_u32(++ties) == 0) best_mv = legal.m[i];
    }
    return best_mv;
}

inline Move pick_random_legal(Position& pos, Rng& rng) {
    MoveList legal;
    pos.gen_legal(legal);
    return legal.m[rng.next_u32(static_cast<uint32_t>(legal.n))];
}

// ============================================================================
// Position Mining (heuristic-free)
// ============================================================================
std::vector<Position> mine_diverse_positions(int count, uint64_t seed) {
    Rng rng(seed);
    std::vector<Position> out;
    out.reserve(count);
    while (static_cast<int>(out.size()) < count) {
        Position pos = Position::startpos();
        int plies = 6 + static_cast<int>(rng.next_u32(55));
        bool alive = true;
        for (int p = 0; p < plies; ++p) {
            MoveList legal; pos.gen_legal(legal);
            if (legal.n == 0 || pos.is_insufficient_material() || pos.halfmove >= 100) { alive = false; break; }
            Move mv;
            if (rng.next_u32(2) == 0) {
                int caps[256], nc = 0;
                for (int i = 0; i < legal.n; ++i) if (legal.m[i].flags & 4) caps[nc++] = i;
                mv = nc ? legal.m[caps[rng.next_u32(nc)]] : legal.m[rng.next_u32(legal.n)];
            } else mv = legal.m[rng.next_u32(legal.n)];
            pos.make_move(mv);
        }
        if (alive && pos.count_legal() >= 3) out.push_back(pos);
    }
    return out;
}

std::vector<Position> mine_crucibles(int count, uint64_t seed) {
    Rng rng(seed);
    std::vector<Position> out;
    out.reserve(count);
    int attempts = 0;
    while (static_cast<int>(out.size()) < count && attempts < count * 50) {
        ++attempts;
        Position pos = Position::startpos();
        int plies = 8 + static_cast<int>(rng.next_u32(48));
        bool ok = true;
        for (int p = 0; p < plies; ++p) {
            MoveList legal; pos.gen_legal(legal);
            if (legal.n == 0 || pos.is_insufficient_material() || pos.halfmove >= 100) { ok = false; break; }
            int caps[256], nc = 0;
            for (int i = 0; i < legal.n; ++i) if (legal.m[i].flags & 4) caps[nc++] = i;
            Move mv = (nc && rng.next_u32(10) < 4) ? legal.m[caps[rng.next_u32(nc)]] : legal.m[rng.next_u32(legal.n)];
            pos.make_move(mv);
        }
        if (!ok) continue;
        MoveList legal; pos.gen_legal(legal);
        if (legal.n < 4 || legal.n > 55) continue;
        bool has_cap = false;
        for (int i = 0; i < legal.n; ++i) if (legal.m[i].flags & 4) { has_cap = true; break; }
        if (has_cap || pos.in_check(pos.stm)) out.push_back(pos);
    }
    return out;
}

std::vector<Position> generate_4ply_openings(int count, uint64_t seed) {
    Rng rng(seed);
    std::vector<Position> out; out.reserve(count);
    while (static_cast<int>(out.size()) < count) {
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

// ============================================================================
// Diagnostics & Evolution Fitness (STRICT 0-TREE)
// ============================================================================
struct Diagnostics {
    float mean_rho = 0, mean_coh_residual = 0, mean_drift = 0, mean_spatial_var = 0;
    float mean_wall_bp = 0, mean_curl = 0;
    float leak_base = 0, xray = 0;
    float leak_vec[8]{};
    float beta_mem = 0, w_tear = 0, w_csd = 0;
    float w_wall_ray = 0, w_wall_pawn = 0, w_wall_err = 0, w_wall_king_corner = 0, w_mem_damp = 0;
    float g_charges[6]{}, g_ratios[6]{};
    float center_norm = 0, corner_norm = 0, center_vs_corner_ratio = 0;
};

Diagnostics compute_diagnostics(const UnpackedGenomeV2& ug, const std::vector<Position>& boards) {
    static constexpr EvalCfg FULL_CFG{true, true, true, true, true};
    Diagnostics d;
    d.leak_base = ug.leak_base;
    d.xray = ug.xray;
    for (int ch = 0; ch < 8; ++ch) d.leak_vec[ch] = ug.leak_vec[ch];
    d.beta_mem = ug.beta_mem;
    d.w_tear = ug.w_tear;
    d.w_csd = ug.w_csd;
    d.w_wall_ray = ug.w_wall_ray;
    d.w_wall_pawn = ug.w_wall_pawn;
    d.w_wall_err = ug.w_wall_err;
    d.w_wall_king_corner = ug.w_wall_king_corner;
    d.w_mem_damp = ug.w_mem_damp;
    for (int t = 0; t < 6; ++t) {
        d.g_charges[t] = ug.g_type[t + 1];
        d.g_ratios[t] = ug.g_type[t + 1] / (ug.g_type[1] + 1e-6f);
    }
    int N = static_cast<int>(boards.size());
    double sr = 0, sc = 0, sd = 0, sv = 0, scn = 0, skn = 0, swp = 0, srl = 0;
    for (int i = 0; i < N; ++i) {
        FieldEvalResult r = eval_field_v2(boards[i].b, boards[i].stm, ug, FULL_CFG, nullptr, nullptr, CHECK_K, true, true);
        sr += r.rho; sc += r.coh_residual; sd += r.drift; sv += r.spatial_var;
        scn += r.center_norm; skn += r.corner_norm; swp += r.wall_backpressure; srl += r.local_curl;
    }
    d.mean_rho = static_cast<float>(sr / N);
    d.mean_coh_residual = static_cast<float>(sc / N);
    d.mean_drift = static_cast<float>(sd / N);
    d.mean_spatial_var = static_cast<float>(sv / N);
    d.center_norm = static_cast<float>(scn / N);
    d.corner_norm = static_cast<float>(skn / N);
    d.center_vs_corner_ratio = static_cast<float>(scn / (skn + 1e-6));
    d.mean_wall_bp = static_cast<float>(swp / N);
    d.mean_curl = static_cast<float>(srl / N);
    return d;
}

float eval_coherence_gate(const UnpackedGenomeV2& ug, const std::vector<Position>& gate) {
    static constexpr EvalCfg FULL_CFG{true, true, true, true, true};
    float pen = 0.0f;
    for (const auto& pos : gate) {
        FieldEvalResult r = eval_field_v2(pos.b, pos.stm, ug, FULL_CFG, nullptr, nullptr, CHECK_K, true, true);
        if (r.rho >= 0.95f) pen += 10.0f + 20.0f * (r.rho - 0.95f);
        else if (r.rho > 0.70f) pen += 1.5f * (r.rho - 0.70f);
        if (r.drift > 0.25f) pen += 4.0f * (r.drift - 0.25f);
        if (r.spatial_var < 0.004f) pen += 15.0f * (0.004f - r.spatial_var);
    }
    return -pen / static_cast<float>(gate.size());
}

// 0-Tree Crucible evaluation: pick_notree_v2 selects move purely without branching,
// environment scores post-move viability cone (opponent worst-reply mobility ratio & mate).
float eval_crucibles_notree(const UnpackedGenomeV2& ug, const std::vector<Position>& crucibles) {
    static constexpr EvalCfg FULL_CFG{true, true, true, true, true};
    double total = 0.0;
    for (const auto& cp : crucibles) {
        Position pos = cp;
        int persp = pos.stm;
        Move m1 = pick_notree_v2(pos, ug, FULL_CFG, nullptr, nullptr, nullptr);
        pos.make_move(m1);
        double val;
        if (pos.is_insufficient_material() || pos.halfmove >= 100) val = 0.0;
        else {
            MoveList opp; pos.gen_legal(opp);
            if (opp.n == 0) val = pos.in_check(pos.stm) ? 12.0 : 0.0;
            else {
                double worst = 1e9;
                for (int j = 0; j < opp.n; ++j) {
                    Undo u2 = pos.make_move(opp.m[j]);
                    double v2;
                    if (pos.is_insufficient_material() || pos.halfmove >= 100) v2 = 0.0;
                    else {
                        int ls = pos.count_legal();
                        if (ls == 0) v2 = pos.in_check(pos.stm) ? -12.0 : 0.0;
                        else {
                            int lo = count_legal_for_side(pos, -persp);
                            v2 = std::log(ls + 1.0) - std::log(lo + 1.0);
                        }
                    }
                    pos.unmake_move(opp.m[j], u2);
                    if (v2 < worst) { worst = v2; if (worst <= -11.5) break; }
                }
                val = worst;
            }
        }
        total += val;
    }
    return static_cast<float>(total / crucibles.size());
}

float play_extinction_game_v2(const Position& start_pos, const UnpackedGenomeV2& wug,
                              const UnpackedGenomeV2& bug, int max_plies = 80) {
    static constexpr EvalCfg FULL_CFG{true, true, true, true, true};
    Position pos = start_pos;
    FieldState prev_field;
    prev_field.clear();
    FieldState next_field;
    uint64_t hist[256]; int hlen = 0; hist[hlen++] = pos.hash;
    double mob_sum = 0.0; int mob_steps = 0; double res = 0.0;
    for (int ply = 0; ply < max_plies; ++ply) {
        MoveList legal; pos.gen_legal(legal);
        if (legal.n == 0) {
            res = pos.in_check(pos.stm) ? ((pos.stm == 1) ? -15.0 : 15.0) : 0.0;
            break;
        }
        if (pos.halfmove >= 100 || pos.is_insufficient_material() || is_repetition(hist, hlen)) {
            res = 0.0; break;
        }
        if ((ply & 1) == 0) {
            int lw = (pos.stm == 1) ? legal.n : count_legal_for_side(pos, 1);
            int lb = (pos.stm == -1) ? legal.n : count_legal_for_side(pos, -1);
            mob_sum += std::log(lw + 1.0) - std::log(lb + 1.0);
            ++mob_steps;
        }
        const UnpackedGenomeV2& cur = (pos.stm == 1) ? wug : bug;
        Move mv = pick_notree_v2(pos, cur, FULL_CFG, &prev_field, &next_field, nullptr);
        pos.make_move(mv);
        prev_field = next_field;
        if (hlen < 256) hist[hlen++] = pos.hash;
    }
    return static_cast<float>(res + 4.0 * (mob_steps ? mob_sum / mob_steps : 0.0));
}

// ============================================================================
// Tournament (100 games/pairing, 50W+50B, max 120 plies)
// ============================================================================
enum AgentType {
    AGENT_V2_FULL = 0,
    AGENT_V2_NOMEM = 1,
    AGENT_V2_NOWALL = 2,
    AGENT_V1_1PLY = 3,
    AGENT_MOBILITY_0TREE = 4,
    AGENT_RANDOM = 5,
    AGENT_V1_2PLY_YARDSTICK = 6
};

const char* agent_name(int a) {
    switch (a) {
        case AGENT_V2_FULL: return "NoTree-v2-Full";
        case AGENT_V2_NOMEM: return "NoTree-v2-NoMemory";
        case AGENT_V2_NOWALL: return "NoTree-v2-NoWallReflect";
        case AGENT_V1_1PLY: return "NoTree-v1-Champion-1Ply";
        case AGENT_MOBILITY_0TREE: return "Pure-Mobility-0Tree";
        case AGENT_RANDOM: return "Random-Legal";
        case AGENT_V1_2PLY_YARDSTICK: return "v1-Champion-2Ply [OUTSIDE CORE FOCUS — AUXILIARY 2-PLY TREE YARDSTICK]";
        default: return "Unknown";
    }
}

bool agent_outside_core(int a) { return a == AGENT_V1_2PLY_YARDSTICK; }

Move pick_agent_move(int a, Position& pos, const UnpackedGenomeV2& v2ug,
                     const UnpackedGenomeV2& v1ug,
                     const FieldState* prev_field, FieldState* next_field, Rng& rng) {
    static constexpr EvalCfg CFG_FULL{true, true, true, true, true};
    static constexpr EvalCfg CFG_NOMEM{false, true, true, false, true};
    static constexpr EvalCfg CFG_NOWALL{true, false, true, true, true};
    switch (a) {
        case AGENT_V2_FULL:
            return pick_notree_v2(pos, v2ug, CFG_FULL, prev_field, next_field, &rng);
        case AGENT_V2_NOMEM:
            if (next_field) next_field->clear();
            return pick_notree_v2(pos, v2ug, CFG_NOMEM, nullptr, nullptr, &rng);
        case AGENT_V2_NOWALL:
            return pick_notree_v2(pos, v2ug, CFG_NOWALL, prev_field, next_field, &rng);
        case AGENT_V1_1PLY:
            if (next_field) next_field->clear();
            return pick_v1_1ply(pos, v1ug, &rng);
        case AGENT_MOBILITY_0TREE:
            if (next_field) next_field->clear();
            return pick_pure_mobility_0tree(pos, &rng);
        case AGENT_V1_2PLY_YARDSTICK:
            if (next_field) next_field->clear();
            return pick_v1_2ply_yardstick(pos, v1ug, &rng);
        default:
            if (next_field) next_field->clear();
            return pick_random_legal(pos, rng);
    }
}

struct PairingResult {
    int a = 0, b = 0, games = 0, wins_a = 0, draws = 0, wins_b = 0;
    double score_rate = 0, ci95_low = 0, ci95_high = 0, elo_diff = 0, mean_mob_margin = 0;
    bool outside_core_focus = false;
};

double wilson(double s, int n, bool hi) {
    double z = 1.959964, z2 = z * z, denom = 1.0 + z2 / n;
    double c = (s + z2 / (2.0 * n)) / denom;
    double h = (z / denom) * std::sqrt(s * (1.0 - s) / n + z2 / (4.0 * n * n));
    return hi ? std::min(1.0, c + h) : std::max(0.0, c - h);
}

double score_to_elo(double s) {
    double sc = std::max(0.005, std::min(0.995, s));
    return -400.0 * std::log10((1.0 - sc) / sc);
}

PairingResult run_pairing_mt(int agent_a, int agent_b, const std::vector<Position>& openings,
                             const UnpackedGenomeV2& v2ug, const UnpackedGenomeV2& v1ug,
                             int nthreads, uint64_t base_seed) {
    int total = static_cast<int>(openings.size()) * 2;
    std::atomic<int> next_g{0};
    std::vector<int> outc(total, 0);
    std::vector<double> mobs(total, 0.0);
    auto worker = [&]() {
        while (true) {
            int g = next_g.fetch_add(1, std::memory_order_relaxed);
            if (g >= total) break;
            bool aw = ((g & 1) == 0);
            int wa = aw ? agent_a : agent_b, ba = aw ? agent_b : agent_a;
            Rng rng(base_seed + static_cast<uint64_t>(g) * 0x9E3779B97F4A7C15ULL);
            Position pos = openings[g >> 1];
            FieldState shared_prev_field, next_field;
            FieldState own_prev_field[2]; // 0 = Black, 1 = White (fallback when opp has no memory)
            shared_prev_field.clear();
            next_field.clear();
            own_prev_field[0].clear();
            own_prev_field[1].clear();
            uint64_t hist[256]; int hlen = 0; hist[hlen++] = pos.hash;
            int rw = 0;
            for (int ply = 0; ply < 120; ++ply) {
                MoveList l; pos.gen_legal(l);
                if (!l.n) { rw = pos.in_check(pos.stm) ? ((pos.stm == 1) ? -1 : 1) : 0; break; }
                if (pos.halfmove >= 100 || pos.is_insufficient_material() || is_repetition(hist, hlen)) { rw = 0; break; }
                int side_idx = (pos.stm == 1) ? 1 : 0;
                int side_agent = (pos.stm == 1) ? wa : ba;
                // Prefer exact 1-ply opponent-frame memory via Pi_Z2; if opponent is memory-less,
                // retain this side's own last settled field (same-frame) via a flipped bridge.
                FieldState mem_bridge;
                const FieldState* mem_arg = &shared_prev_field;
                if (!shared_prev_field.valid && own_prev_field[side_idx].valid) {
                    pi_z2_flip(own_prev_field[side_idx], mem_bridge);
                    mem_arg = &mem_bridge;
                }
                Move mv = pick_agent_move(side_agent, pos, v2ug, v1ug, mem_arg, &next_field, rng);
                pos.make_move(mv);
                shared_prev_field = next_field;
                if (next_field.valid) own_prev_field[side_idx] = next_field;
                if (hlen < 256) hist[hlen++] = pos.hash;
            }
            int as = aw ? 1 : -1;
            mobs[g] = std::log(count_legal_for_side(pos, as) + 1.0) -
                      std::log(count_legal_for_side(pos, -as) + 1.0);
            outc[g] = aw ? rw : -rw;
        }
    };
    std::vector<std::thread> ths;
    for (int t = 0; t < nthreads; ++t) ths.emplace_back(worker);
    for (auto& th : ths) th.join();
    PairingResult pr;
    pr.a = agent_a; pr.b = agent_b; pr.games = total;
    pr.outside_core_focus = agent_outside_core(agent_a) || agent_outside_core(agent_b);
    double ms = 0.0;
    for (int g = 0; g < total; ++g) {
        if (outc[g] == 1) ++pr.wins_a;
        else if (outc[g] == -1) ++pr.wins_b;
        else ++pr.draws;
        ms += mobs[g];
    }
    pr.score_rate = (pr.wins_a + 0.5 * pr.draws) / total;
    pr.ci95_low = wilson(pr.score_rate, total, false);
    pr.ci95_high = wilson(pr.score_rate, total, true);
    pr.elo_diff = score_to_elo(pr.score_rate);
    pr.mean_mob_margin = ms / total;
    return pr;
}

// ============================================================================
// Retrospective "Shadow of a Blunder" Study (Pure 0-Tree Observables)
// ============================================================================
struct ObsVec {
    float trauma = 0, rho_csd = 0, tissue_tear = 0, wall_bp = 0, local_curl = 0;
};

struct ShadowTrajectory {
    std::string source;        // "masterpiece_pgn" or "selfplay_mined"
    std::string label;         // event name or game id
    std::string collapse_type; // "checkmate" or "queen_loss"
    int victim_side = 1;       // +1 White, -1 Black
    int collapse_ply = 0;      // T
    ObsVec obs[6];             // T-5, T-4, T-3, T-2, T-1, T
};

// Compute 0-tree observables from victim_side's canonical frame across a 6-ply window ending at T
bool measure_window(const std::vector<Position>& positions, int T, int victim_side,
                    const UnpackedGenomeV2& ug, ObsVec out_obs[6]) {
    if (T < 5 || T >= static_cast<int>(positions.size())) return false;
    static constexpr EvalCfg FULL_CFG{true, true, true, true, true};
    FieldState prev_same;
    prev_same.clear();

    // Warm-up memory from max(0, T-7) so T-5 already has live cross-turn tissue memory!
    int start = std::max(0, T - 7);
    FieldState cur_same;
    for (int t = start; t <= T; ++t) {
        FieldEvalResult r = eval_field_v2(
            positions[t].b, victim_side, ug, FULL_CFG,
            prev_same.valid ? &prev_same : nullptr,
            &cur_same,
            CHECK_K, true, true
        );
        if (t >= T - 5) {
            int k = t - (T - 5);
            out_obs[k] = {r.trauma, r.rho, r.tissue_tear, r.wall_backpressure, r.local_curl};
        }
        prev_same = cur_same;
    }
    return true;
}

// Compute observable summary statistics for a window set
struct StatSummary {
    double mean = 0, sd = 0;
};
StatSummary compute_stat(const std::vector<double>& vals) {
    if (vals.empty()) return {0.0, 0.0};
    double m = 0.0;
    for (double v : vals) m += v;
    m /= static_cast<double>(vals.size());
    double vsum = 0.0;
    for (double v : vals) { double d = v - m; vsum += d * d; }
    double sd = (vals.size() > 1) ? std::sqrt(vsum / static_cast<double>(vals.size() - 1)) : 0.0;
    return {m, sd};
}

double cohens_d(const StatSummary& a, const StatSummary& b, int na, int nb) {
    if (na < 2 || nb < 2) return 0.0;
    double pooled_var = (((na - 1) * a.sd * a.sd) + ((nb - 1) * b.sd * b.sd)) / (na + nb - 2);
    double pooled_sd = std::sqrt(std::max(1e-12, pooled_var));
    return (a.mean - b.mean) / pooled_sd;
}

double welch_z(const StatSummary& a, const StatSummary& b, int na, int nb) {
    if (na < 2 || nb < 2) return 0.0;
    double se = std::sqrt((a.sd * a.sd) / na + (b.sd * b.sd) / nb);
    return (se > 1e-12) ? (a.mean - b.mean) / se : 0.0;
}

// ============================================================================
// JSON Output Helpers
// ============================================================================
void write_farr(std::ostream& os, const float* a, int n, int prec = 6) {
    os << "[";
    for (int i = 0; i < n; ++i) { if (i) os << ","; os << std::setprecision(prec) << a[i]; }
    os << "]";
}

std::string json_escape(const std::string& s) {
    std::string out;
    for (char c : s) {
        if (c == '\\') out += "\\\\";
        else if (c == '"') out += "\\\"";
        else if (c == '\n') out += "\\n";
        else if (c == '\r') out += "\\r";
        else if (c == '\t') out += "\\t";
        else out.push_back(c);
    }
    return out;
}

void write_diag(std::ostream& os, const Diagnostics& d) {
    os << "{\"mean_rho\":" << std::setprecision(6) << d.mean_rho
       << ",\"coh_residual\":" << d.mean_coh_residual
       << ",\"mean_drift\":" << d.mean_drift
       << ",\"mean_spatial_var\":" << d.mean_spatial_var
       << ",\"mean_wall_backpressure\":" << d.mean_wall_bp
       << ",\"mean_local_curl\":" << d.mean_curl
       << ",\"leak_base\":" << d.leak_base
       << ",\"leak_vec\":"; write_farr(os, d.leak_vec, 8);
    os << ",\"xray\":" << d.xray
       << ",\"beta_mem\":" << d.beta_mem
       << ",\"w_tear\":" << d.w_tear
       << ",\"w_csd\":" << d.w_csd
       << ",\"w_wall_ray\":" << d.w_wall_ray
       << ",\"w_wall_pawn\":" << d.w_wall_pawn
       << ",\"w_wall_err\":" << d.w_wall_err
       << ",\"w_wall_king_corner\":" << d.w_wall_king_corner
       << ",\"w_mem_damp\":" << d.w_mem_damp
       << ",\"g_charges\":"; write_farr(os, d.g_charges, 6);
    os << ",\"g_ratios_vs_pawn\":"; write_farr(os, d.g_ratios, 6);
    os << ",\"center_norm\":" << d.center_norm
       << ",\"corner_norm\":" << d.corner_norm
       << ",\"center_vs_corner_ratio\":" << d.center_vs_corner_ratio << "}";
}

void write_pair(std::ostream& os, const PairingResult& pr) {
    os << "{\"agent_a\":\"" << json_escape(agent_name(pr.a))
       << "\",\"agent_b\":\"" << json_escape(agent_name(pr.b))
       << "\",\"outside_core_focus\":" << (pr.outside_core_focus ? "true" : "false")
       << ",\"games\":" << pr.games
       << ",\"wins_a\":" << pr.wins_a << ",\"draws\":" << pr.draws << ",\"wins_b\":" << pr.wins_b
       << ",\"score_rate\":" << std::setprecision(6) << pr.score_rate
       << ",\"ci95\":[" << pr.ci95_low << "," << pr.ci95_high << "]"
       << ",\"elo_diff\":" << pr.elo_diff
       << ",\"mean_mob_margin\":" << pr.mean_mob_margin << "}";
}

} // namespace

int main(int argc, char** argv) {
    std::cout << std::unitbuf;
    auto t_start = std::chrono::steady_clock::now();

    std::string v1_path = "/home/antigravity/invariant-vector-chess/versions/v1_invariant_vector_core/arena/champion_genome.json";
    std::string pgn_path = "/home/antigravity/invariant-vector-chess/branches/01_precedent_and_novelty_explorer/data/classic_masterpieces.pgn";
    std::string out_dir = "/home/antigravity/invariant-vector-chess/branches/06_temporal_continuity_and_wall_backpressure";
    if (argc >= 2) out_dir = argv[1];

    int num_threads = std::min(MAX_THREADS, static_cast<int>(std::max(1u, std::thread::hardware_concurrency())));
    std::cout << "=== NoTree-Coherent-v2: Temporal Continuity & Wall Back-Pressure (STRICT 0-SEARCH) ===\n"
              << "Threads: " << num_threads << " (cap " << MAX_THREADS << ") | W_COUNT: " << W_COUNT
              << " | Gens: " << NUM_GENS << " | Pop: " << POP_SIZE << "\n";

    // Hard Perft Gate
    std::string perft_report;
    if (!verify_perft(perft_report)) {
        std::cerr << "PERFT FAILED: " << perft_report << "\n";
        return 1;
    }
    std::cout << "[PERFT OK] " << perft_report << "\n";

    // Load frozen v1 684p champion genome
    std::array<float, V1_W_COUNT> v1_theta{};
    if (!load_v1_champion_genome(v1_path, v1_theta)) {
        std::cerr << "Failed to load v1 champion genome from " << v1_path << "\n";
        return 2;
    }
    UnpackedGenomeV2 v1_ug;
    v1_ug.unpack_v1(v1_theta);
    std::cout << "[V1 LOADED] leak=" << std::fixed << std::setprecision(4) << v1_ug.leak_base
              << " xray=" << v1_ug.xray << " Q/P=" << (v1_ug.g_type[5] / v1_ug.g_type[1]) << "x\n";

    // Heuristic-free pools
    auto diag_boards = mine_diverse_positions(160, 0xA1B2C3D4E5F60718ULL);
    auto gate_pool = mine_diverse_positions(32, 0x0F1E2D3C4B5A6978ULL);
    auto crucible_pool = mine_crucibles(112, 0xDEADBEEF1337CAFEULL);
    auto open_pool = generate_4ply_openings(128, 0x55AA55AA12345678ULL);

    // Initialize Gen 0: flat piece charges g=0.825 (w[664..669]=0), zero PSTs, zero centerBias
    Rng init_rng(424242ULL);
    std::array<float, W_COUNT> theta{};
    theta.fill(0.0f);
    for (int i = 0; i < 512; ++i) theta[i] = init_rng.next_normal() * 0.08f;
    for (int i = 528; i < 656; ++i) theta[i] = init_rng.next_normal() * 0.08f;
    // Note: [664..669] = 0 -> g_type = 0.825 flat; [684..699] = 0 -> symmetric neutral priors
    UnpackedGenomeV2 gen0_ug;
    gen0_ug.unpack_v2(theta);

    // Micro-benchmark + exact Z2 involution check
    {
        auto b0 = std::chrono::steady_clock::now();
        volatile float sink = 0.0f;
        static constexpr EvalCfg FULL_CFG{true, true, true, true, true};
        for (int rep = 0; rep < 3; ++rep)
            for (const auto& pos : diag_boards)
                sink = sink + eval_field_v2(pos.b, pos.stm, gen0_ug, FULL_CFG, nullptr, nullptr, DEFAULT_K, false, true).total_score;
        auto b1 = std::chrono::steady_clock::now();
        double us = std::chrono::duration<double, std::micro>(b1 - b0).count() / (3.0 * diag_boards.size());

        // Verify Pi_Z2^2 == I and exact Z2 equivariance of field evaluation
        FieldState f1, f2, f3;
        eval_field_v2(diag_boards[0].b, 1, gen0_ug, FULL_CFG, nullptr, &f1, CHECK_K, false, true);
        pi_z2_flip(f1, f2);
        pi_z2_flip(f2, f3);
        float max_inv_err = 0.0f;
        for (int sq = 0; sq < 64; ++sq) {
            __m256 d = _mm256_sub_ps(f1.v[sq], f3.v[sq]);
            max_inv_err = std::max(max_inv_err, vec_l2_avx2(d));
        }
        // Check Seed+Field Z2 equivariance on flipped board
        int8_t fb[64];
        for (int r = 0; r < 8; ++r)
            for (int c = 0; c < 8; ++c)
                fb[r * 8 + c] = static_cast<int8_t>(-diag_boards[0].b[(7 - r) * 8 + c]);
        float t_w = eval_field_v2(diag_boards[0].b, 1, gen0_ug, FULL_CFG, nullptr, nullptr, DEFAULT_K, false, true).trauma;
        float t_b = eval_field_v2(fb, -1, gen0_ug, FULL_CFG, nullptr, nullptr, DEFAULT_K, false, true).trauma;
        std::cout << std::fixed << std::setprecision(4)
                  << "[BENCH] eval_field_v2=" << us << " us/eval (1 core) | Pi_Z2^2_err=" << max_inv_err
                  << " | Z2_board_flip_diff=" << std::fabs(t_w - t_b) << "\n";
        if (max_inv_err > 1e-5f || std::fabs(t_w - t_b) > 1e-4f) {
            std::cerr << "Z2 INVARIANCE CHECK FAILED!\n";
            return 3;
        }
    }

    // Antithetic sep-NES + Adam evolution (100 gens, pop 32, 2 threads)
    std::array<float, W_COUNT> m_adam{}, v_adam{};
    m_adam.fill(0.0f); v_adam.fill(0.0f);
    constexpr float beta1 = 0.85f, beta2 = 0.98f, eps_adam = 1e-8f;

    struct GenLog {
        int gen;
        float mean_fit, mean_coherence, val_crucible, mean_arena_mag;
        Diagnostics diag;
    };
    std::vector<GenLog> history;
    Rng evo_rng(20261231ULL);

    {
        Diagnostics d0 = compute_diagnostics(gen0_ug, diag_boards);
        float coh0 = eval_coherence_gate(gen0_ug, std::vector<Position>(gate_pool.begin(), gate_pool.begin() + 16));
        float cru0 = eval_crucibles_notree(gen0_ug, std::vector<Position>(crucible_pool.begin(), crucible_pool.begin() + 40));
        history.push_back({0, coh0 + cru0, coh0, cru0, 0.0f, d0});
        std::cout << std::fixed << std::setprecision(3)
                  << "[Gen   0] rho=" << d0.mean_rho << " val_cru=" << cru0 << " coh=" << coh0
                  << " leak_b=" << d0.leak_base << " beta_mem=" << d0.beta_mem
                  << " w_wall_r=" << d0.w_wall_ray << " w_wall_p=" << d0.w_wall_pawn
                  << " g=[" << d0.g_charges[0] << "," << d0.g_charges[1] << "," << d0.g_charges[2] << ","
                  << d0.g_charges[3] << "," << d0.g_charges[4] << "," << d0.g_charges[5] << "]\n";
    }

    std::array<float, W_COUNT> best_theta = theta;
    float best_crucible = -1e9f;
    auto t_evo0 = std::chrono::steady_clock::now();

    for (int gen = 1; gen <= NUM_GENS; ++gen) {
        float prog = static_cast<float>(gen - 1) / static_cast<float>(NUM_GENS);
        float sig_nn = 0.09f - 0.03f * prog;
        float sig_meta = 0.14f - 0.05f * prog;
        float lr_nn = 0.030f * (1.0f - 0.55f * prog);
        float lr_meta = 0.060f * (1.0f - 0.45f * prog);

        std::vector<Position> batch_gate(6);
        for (int i = 0; i < 6; ++i) batch_gate[i] = gate_pool[(gen * 7 + i) % gate_pool.size()];
        std::vector<Position> batch_cru(8);
        for (int i = 0; i < 8; ++i) batch_cru[i] = crucible_pool[(gen * 13 + i * 5) % crucible_pool.size()];
        Position arena_open = open_pool[gen % open_pool.size()];

        std::vector<std::array<float, W_COUNT>> eps(POP_PAIRS), wp(POP_PAIRS), wm(POP_PAIRS);
        for (int p = 0; p < POP_PAIRS; ++p) {
            for (int i = 0; i < W_COUNT; ++i) {
                float e = evo_rng.next_normal();
                eps[p][i] = e;
                float s = (i >= 664) ? sig_meta : sig_nn;
                wp[p][i] = clampf(theta[i] + s * e, -1.5f, 1.5f);
                wm[p][i] = clampf(theta[i] - s * e, -1.5f, 1.5f);
            }
        }

        std::vector<float> fp(POP_PAIRS), fm(POP_PAIRS), cp(POP_PAIRS), cm(POP_PAIRS);
        std::vector<float> kp(POP_PAIRS), km(POP_PAIRS), ad(POP_PAIRS);
        std::atomic<int> next_p{0};
        auto worker = [&]() {
            while (true) {
                int p = next_p.fetch_add(1, std::memory_order_relaxed);
                if (p >= POP_PAIRS) break;
                UnpackedGenomeV2 ugp, ugm;
                ugp.unpack_v2(wp[p]);
                ugm.unpack_v2(wm[p]);
                cp[p] = eval_coherence_gate(ugp, batch_gate);
                cm[p] = eval_coherence_gate(ugm, batch_gate);
                kp[p] = eval_crucibles_notree(ugp, batch_cru);
                km[p] = eval_crucibles_notree(ugm, batch_cru);
                float g1 = play_extinction_game_v2(arena_open, ugp, ugm, 32);
                float g2 = play_extinction_game_v2(arena_open, ugm, ugp, 32);
                ad[p] = 0.5f * (g1 - g2);
                float l2p = 0.0f, l2m = 0.0f;
                for (int i = 0; i < W_COUNT; ++i) { l2p += wp[p][i]*wp[p][i]; l2m += wm[p][i]*wm[p][i]; }
                l2p *= (0.012f / W_COUNT); l2m *= (0.012f / W_COUNT);
                fp[p] = 1.0f * cp[p] + 2.0f * kp[p] + 0.35f * ad[p] - l2p;
                fm[p] = 1.0f * cm[p] + 2.0f * km[p] - 0.35f * ad[p] - l2m;
            }
        };
        std::vector<std::thread> ths;
        for (int t = 0; t < num_threads; ++t) ths.emplace_back(worker);
        for (auto& th : ths) th.join();

        std::array<float, POP_SIZE> all_f{};
        for (int p = 0; p < POP_PAIRS; ++p) { all_f[2*p] = fp[p]; all_f[2*p+1] = fm[p]; }
        std::array<int, POP_SIZE> ord{};
        std::iota(ord.begin(), ord.end(), 0);
        std::sort(ord.begin(), ord.end(), [&](int a, int b) { return all_f[a] < all_f[b]; });
        std::array<float, POP_SIZE> sh{};
        for (int r = 0; r < POP_SIZE; ++r) sh[ord[r]] = static_cast<float>(r) / (POP_SIZE - 1) - 0.5f;

        std::array<float, W_COUNT> grad{}; grad.fill(0.0f);
        for (int p = 0; p < POP_PAIRS; ++p) {
            float df = sh[2*p] - sh[2*p+1];
            for (int i = 0; i < W_COUNT; ++i) grad[i] += df * eps[p][i];
        }
        float inv_n = 1.0f / POP_PAIRS;
        float bc1 = 1.0f - std::pow(beta1, static_cast<float>(gen));
        float bc2 = 1.0f - std::pow(beta2, static_cast<float>(gen));
        for (int i = 0; i < W_COUNT; ++i) {
            float g = grad[i] * inv_n;
            m_adam[i] = beta1 * m_adam[i] + (1.0f - beta1) * g;
            v_adam[i] = beta2 * v_adam[i] + (1.0f - beta2) * g * g;
            float lr = (i >= 664) ? lr_meta : lr_nn;
            theta[i] = clampf(theta[i] + lr * (m_adam[i]/bc1) / (std::sqrt(v_adam[i]/bc2) + eps_adam), -1.5f, 1.5f);
        }

        if (gen % 10 == 0 || gen == NUM_GENS) {
            float mf = 0, mc = 0, ma = 0;
            for (int p = 0; p < POP_PAIRS; ++p) {
                mf += 0.5f * (fp[p] + fm[p]);
                mc += 0.5f * (cp[p] + cm[p]);
                ma += std::fabs(ad[p]);
            }
            mf /= POP_PAIRS; mc /= POP_PAIRS; ma /= POP_PAIRS;
            UnpackedGenomeV2 cur_ug; cur_ug.unpack_v2(theta);
            Diagnostics d = compute_diagnostics(cur_ug, diag_boards);
            float val_cru = eval_crucibles_notree(cur_ug, std::vector<Position>(crucible_pool.begin(), crucible_pool.begin() + 24));
            if (val_cru > best_crucible) { best_crucible = val_cru; best_theta = theta; }
            history.push_back({gen, mf, mc, val_cru, ma, d});
            double elapsed = std::chrono::duration<double>(std::chrono::steady_clock::now() - t_evo0).count();
            std::cout << std::fixed << std::setprecision(3)
                      << "[Gen " << std::setw(3) << gen << " | " << std::setw(5) << elapsed << "s] "
                      << "rho=" << d.mean_rho << " val_cru=" << val_cru << " coh=" << mc
                      << " beta=" << d.beta_mem << " wT=" << d.w_tear << " wC=" << d.w_csd
                      << " wR=" << d.w_wall_ray << " wP=" << d.w_wall_pawn
                      << " g=[" << d.g_charges[0] << "," << d.g_charges[1] << "," << d.g_charges[2] << ","
                      << d.g_charges[3] << "," << d.g_charges[4] << "," << d.g_charges[5] << "]\n";
        }
    }

    // Select stronger checkpoint between final & best validation checkpoint on 48 crucibles
    {
        UnpackedGenomeV2 u_fin, u_best;
        u_fin.unpack_v2(theta);
        u_best.unpack_v2(best_theta);
        std::vector<Position> full_cru(crucible_pool.begin(), crucible_pool.begin() + 48);
        float c_fin = eval_crucibles_notree(u_fin, full_cru);
        float c_best = eval_crucibles_notree(u_best, full_cru);
        std::cout << std::fixed << std::setprecision(4)
                  << "Checkpoint select (48 crucibles): final=" << c_fin << " best_ck=" << c_best << "\n";
        if (c_fin >= c_best) best_theta = theta;
    }

    // Quantize to 700 signed int8 bytes -> 936 Base64 chars
    auto q_bytes = quantize_genome<W_COUNT>(best_theta);
    auto q_floats = dequantize_genome<W_COUNT>(q_bytes);
    std::string b64 = base64_encode(reinterpret_cast<const uint8_t*>(q_bytes.data()), q_bytes.size());

    UnpackedGenomeV2 v2_float_ug, v2_quant_ug;
    v2_float_ug.unpack_v2(best_theta);
    v2_quant_ug.unpack_v2(q_floats);

    float max_w_err = 0.0f;
    for (int i = 0; i < W_COUNT; ++i) max_w_err = std::max(max_w_err, std::fabs(best_theta[i] - q_floats[i]));

    static constexpr EvalCfg FULL_CFG{true, true, true, true, true};
    std::vector<float> tf(diag_boards.size()), tq(diag_boards.size());
    double sum_abs = 0, mf_t = 0, mq_t = 0;
    for (size_t i = 0; i < diag_boards.size(); ++i) {
        tf[i] = eval_field_v2(diag_boards[i].b, diag_boards[i].stm, v2_float_ug, FULL_CFG, nullptr, nullptr, DEFAULT_K, false, true).total_score;
        tq[i] = eval_field_v2(diag_boards[i].b, diag_boards[i].stm, v2_quant_ug, FULL_CFG, nullptr, nullptr, DEFAULT_K, false, true).total_score;
        sum_abs += std::fabs(tf[i] - tq[i]);
        mf_t += tf[i]; mq_t += tq[i];
    }
    mf_t /= diag_boards.size(); mq_t /= diag_boards.size();
    double cov = 0, vf = 0, vq = 0;
    for (size_t i = 0; i < diag_boards.size(); ++i) {
        double df = tf[i] - mf_t, dq = tq[i] - mq_t;
        cov += df * dq; vf += df * df; vq += dq * dq;
    }
    float score_mae = static_cast<float>(sum_abs / diag_boards.size());
    float score_corr = static_cast<float>(cov / (std::sqrt(vf * vq) + 1e-12));

    Diagnostics cd = compute_diagnostics(v2_quant_ug, diag_boards);
    std::cout << std::fixed << std::setprecision(4)
              << "\n=== Quantized NoTree-Coherent-v2 Diagnostics ===\n"
              << "b64_len=" << b64.size() << " max_w_err=" << max_w_err
              << " score_mae=" << score_mae << " score_corr=" << score_corr << "\n"
              << "rho=" << cd.mean_rho << " coh_res=" << cd.mean_coh_residual
              << " wall_bp=" << cd.mean_wall_bp << " curl=" << cd.mean_curl
              << " ctr/crn=" << cd.center_vs_corner_ratio << "\n"
              << "leak_base=" << cd.leak_base << " xray=" << cd.xray
              << " beta_mem=" << cd.beta_mem << " w_tear=" << cd.w_tear << " w_csd=" << cd.w_csd
              << " w_wall_ray=" << cd.w_wall_ray << " w_wall_pawn=" << cd.w_wall_pawn
              << " w_wall_err=" << cd.w_wall_err << " w_wall_kc=" << cd.w_wall_king_corner
              << " w_mem_damp=" << cd.w_mem_damp << "\nleak_vec=[";
    for (int ch = 0; ch < 8; ++ch) std::cout << (ch ? "," : "") << cd.leak_vec[ch];
    std::cout << "]\ng_charges: ";
    const char* pn[6] = {"P","N","B","R","Q","K"};
    for (int t = 0; t < 6; ++t) std::cout << pn[t] << "=" << cd.g_charges[t] << "(" << cd.g_ratios[t] << "x) ";
    std::cout << "\n";

    // ========================================================================
    // 100-Game-Per-Pairing Color-Balanced No-Tree Ablation Tournament
    // ========================================================================
    std::vector<Position> tourney_openings(open_pool.begin(), open_pool.begin() + 50);
    std::vector<std::pair<int, int>> schedule = {
        // Core 0-Tree ablation & baseline pairings
        {AGENT_V2_FULL, AGENT_V2_NOMEM},
        {AGENT_V2_FULL, AGENT_V2_NOWALL},
        {AGENT_V2_FULL, AGENT_V1_1PLY},
        {AGENT_V2_FULL, AGENT_MOBILITY_0TREE},
        {AGENT_V2_FULL, AGENT_RANDOM},
        {AGENT_V2_NOMEM, AGENT_V1_1PLY},
        {AGENT_V2_NOWALL, AGENT_V1_1PLY},
        {AGENT_V1_1PLY, AGENT_MOBILITY_0TREE},
        {AGENT_V1_1PLY, AGENT_RANDOM},
        {AGENT_MOBILITY_0TREE, AGENT_RANDOM},
        // Explicit auxiliary 2-ply yardstick pairing
        {AGENT_V2_FULL, AGENT_V1_2PLY_YARDSTICK}
    };

    std::cout << "\n=== 100-Game-Per-Pairing Color-Balanced Tournament (50W + 50B, max 120 plies) ===\n";
    std::vector<PairingResult> pairings;
    uint64_t sctr = 0x2000300040005000ULL;
    for (const auto& pr_spec : schedule) {
        auto t0 = std::chrono::steady_clock::now();
        PairingResult pr = run_pairing_mt(pr_spec.first, pr_spec.second, tourney_openings,
                                          v2_quant_ug, v1_ug, num_threads, sctr);
        sctr += 0x10101010ULL;
        double dt = std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count();
        pairings.push_back(pr);
        std::cout << std::fixed << std::setprecision(3)
                  << "  " << agent_name(pr.a) << " vs " << agent_name(pr.b)
                  << ": " << pr.wins_a << "-" << pr.draws << "-" << pr.wins_b
                  << " score=" << pr.score_rate << " CI=[" << pr.ci95_low << "," << pr.ci95_high << "]"
                  << " Elo=" << std::showpos << pr.elo_diff << std::noshowpos
                  << " mob=" << pr.mean_mob_margin << " (" << dt << "s)\n";
    }

    // ========================================================================
    // Retrospective "Shadow of a Blunder" Study (120+ collapses + matched controls)
    // ========================================================================
    std::cout << "\n=== Retrospective 'Shadow of a Blunder' Study (Pure 0-Tree Observables) ===\n";
    std::vector<ShadowTrajectory> collapses;
    std::vector<ObsVec[6]> dummy_ignore; (void)dummy_ignore;
    struct ControlWindow {
        std::string source;
        int end_ply;
        int side;
        ObsVec obs[6];
    };
    std::vector<ControlWindow> calm_controls;
    std::vector<int> collapse_plies;

    // 1) Parse classic_masterpieces.pgn
    auto pgn_games = parse_pgn_file(pgn_path);
    int pgn_parsed_ok = 0, pgn_collapses = 0;
    for (const auto& gm : pgn_games) {
        if (gm.moves.size() < 6) continue;
        ++pgn_parsed_ok;
        std::vector<Position> positions;
        positions.reserve(gm.moves.size() + 1);
        Position pos = Position::startpos();
        positions.push_back(pos);
        for (const auto& mv : gm.moves) {
            pos.make_move(mv);
            positions.push_back(pos);
        }
        int last_ply = static_cast<int>(positions.size()) - 1;
        int T = -1;
        int victim = 1;
        std::string ctype;

        // First look for checkmate at end of game
        if (positions[last_ply].count_legal() == 0 && positions[last_ply].in_check(positions[last_ply].stm) && last_ply >= 6) {
            T = last_ply;
            victim = positions[last_ply].stm;
            ctype = "checkmate";
        } else {
            // Otherwise detect decisive queen loss or resigned final decisive drop (>=5 pts material)
            for (int t = 6; t <= last_ply; ++t) {
                int moved_side = -positions[t].stm;
                int victim_cand = -moved_side;
                int wq_before = count_piece_type(positions[t - 1].b, (victim_cand == 1) ? WQ : BQ);
                int wq_after = count_piece_type(positions[t].b, (victim_cand == 1) ? WQ : BQ);
                if (wq_after < wq_before) {
                    int opp_q_before = count_piece_type(positions[t - 1].b, (moved_side == 1) ? WQ : BQ);
                    int opp_q_next = (t + 1 <= last_ply) ? count_piece_type(positions[t + 1].b, (moved_side == 1) ? WQ : BQ) : opp_q_before;
                    if (opp_q_next >= opp_q_before) {
                        T = t;
                        victim = victim_cand;
                        ctype = "queen_loss";
                        break;
                    }
                }
            }
            if (T < 0 && last_ply >= 8 && (gm.result == "1-0" || gm.result == "0-1")) {
                T = last_ply;
                victim = (gm.result == "1-0") ? -1 : 1;
                ctype = "resignation_terminal";
            }
        }
        if (T >= 6) {
            ShadowTrajectory tr;
            tr.source = "masterpiece_pgn";
            tr.label = gm.event;
            tr.collapse_type = ctype;
            tr.victim_side = victim;
            tr.collapse_ply = T;
            if (measure_window(positions, T, victim, v2_quant_ug, tr.obs)) {
                collapses.push_back(tr);
                collapse_plies.push_back(T);
                ++pgn_collapses;
            }
        }
    }
    std::cout << "[PGN] Loaded " << pgn_games.size() << " games, parsed " << pgn_parsed_ok
              << ", extracted " << pgn_collapses << " masterpiece collapse trajectories.\n";

    // 2) Mine self-play checkmate & queen-loss collapse trajectories + calm control windows
    Rng mine_rng(0xB10BDE1234567890ULL);
    int sp_games = 0, sp_mates = 0, sp_qloss = 0;
    const int target_collapses = 150;
    std::vector<ControlWindow> candidate_calms;

    while (static_cast<int>(collapses.size()) < target_collapses && sp_games < 2600) {
        ++sp_games;
        Position pos = Position::startpos();
        // Mix of realistic pairings: v2-Full vs v1-1Ply, v2-Full vs Random, Mob vs Random, v1-1Ply vs v1-1Ply
        int mode = sp_games % 4;
        int w_ag = (mode == 0) ? AGENT_V2_FULL : (mode == 1) ? AGENT_V2_FULL : (mode == 2) ? AGENT_MOBILITY_0TREE : AGENT_V1_1PLY;
        int b_ag = (mode == 0) ? AGENT_V1_1PLY : (mode == 1) ? AGENT_RANDOM  : (mode == 2) ? AGENT_RANDOM         : AGENT_RANDOM;
        if (sp_games & 1) std::swap(w_ag, b_ag);

        std::vector<Position> positions;
        positions.reserve(105);
        positions.push_back(pos);
        FieldState pf, nf; pf.clear(); nf.clear();
        uint64_t hist[256]; int hlen = 0; hist[hlen++] = pos.hash;
        bool ended_mate = false;

        for (int ply = 0; ply < 100; ++ply) {
            MoveList l; pos.gen_legal(l);
            if (!l.n) { ended_mate = pos.in_check(pos.stm); break; }
            if (pos.halfmove >= 100 || pos.is_insufficient_material() || is_repetition(hist, hlen)) break;
            int ag = (pos.stm == 1) ? w_ag : b_ag;
            Move mv = pick_agent_move(ag, pos, v2_quant_ug, v1_ug, &pf, &nf, mine_rng);
            pos.make_move(mv);
            pf = nf;
            positions.push_back(pos);
            if (hlen < 256) hist[hlen++] = pos.hash;
        }

        int last_ply = static_cast<int>(positions.size()) - 1;
        int found_T = -1;
        int victim = 1;
        std::string ctype;

        if (ended_mate && last_ply >= 7) {
            found_T = last_ply;
            victim = positions[last_ply].stm;
            ctype = "checkmate";
        } else {
            for (int t = 7; t <= last_ply - 1; ++t) {
                int mover = -positions[t].stm;
                int vside = -mover;
                int q_before = count_piece_type(positions[t - 1].b, (vside == 1) ? WQ : BQ);
                int q_after  = count_piece_type(positions[t].b,     (vside == 1) ? WQ : BQ);
                if (q_after < q_before) {
                    int mq_before = count_piece_type(positions[t - 1].b, (mover == 1) ? WQ : BQ);
                    int mq_after  = count_piece_type(positions[t + 1].b, (mover == 1) ? WQ : BQ);
                    int mat_before = material_balance_for_side(positions[t - 1].b, vside);
                    int mat_after  = material_balance_for_side(positions[t + 1].b, vside);
                    if (mq_after >= mq_before && (mat_before - mat_after) >= 7) {
                        found_T = t;
                        victim = vside;
                        ctype = "queen_loss";
                        break;
                    }
                }
            }
        }

        if (found_T >= 6 && static_cast<int>(collapses.size()) < target_collapses) {
            ShadowTrajectory tr;
            tr.source = "selfplay_mined";
            tr.label = "sp_" + std::to_string(sp_games);
            tr.collapse_type = ctype;
            tr.victim_side = victim;
            tr.collapse_ply = found_T;
            if (measure_window(positions, found_T, victim, v2_quant_ug, tr.obs)) {
                collapses.push_back(tr);
                collapse_plies.push_back(found_T);
                if (ctype == "checkmate") ++sp_mates;
                else ++sp_qloss;
            }
        }

        // Also harvest calm non-collapse control windows (no mate / no >=4pt net loss in [c-5..c+4])
        if (last_ply >= 14 && static_cast<int>(candidate_calms.size()) < 450) {
            for (int c = 8; c <= last_ply - 4; c += 5) {
                bool calm = true;
                for (int side : {1, -1}) {
                    int mb = material_balance_for_side(positions[c - 5].b, side);
                    for (int k = c - 4; k <= c + 4; ++k) {
                        if (std::abs(material_balance_for_side(positions[k].b, side) - mb) >= 4) { calm = false; break; }
                    }
                }
                if (ended_mate && c + 4 >= last_ply) calm = false;
                if (calm) {
                    ControlWindow cw;
                    cw.source = "selfplay_calm";
                    cw.end_ply = c;
                    cw.side = (mine_rng.next_u32(2) == 0) ? 1 : -1;
                    if (measure_window(positions, c, cw.side, v2_quant_ug, cw.obs)) {
                        candidate_calms.push_back(cw);
                    }
                }
            }
        }
    }

    // Match calm control windows to collapse plies (within closest available ply)
    std::vector<uint8_t> used_calm(candidate_calms.size(), 0);
    for (int cp : collapse_plies) {
        int best_j = -1, best_diff = 100000;
        for (size_t j = 0; j < candidate_calms.size(); ++j) {
            if (used_calm[j]) continue;
            int df = std::abs(candidate_calms[j].end_ply - cp);
            if (df < best_diff) { best_diff = df; best_j = static_cast<int>(j); }
        }
        if (best_j >= 0) {
            used_calm[best_j] = 1;
            calm_controls.push_back(candidate_calms[best_j]);
        }
    }

    std::cout << "[SHADOW] Mined " << sp_games << " self-play games -> total collapses=" << collapses.size()
              << " (pgn=" << pgn_collapses << ", sp_mate=" << sp_mates << ", sp_qloss=" << sp_qloss
              << ") | matched calm controls=" << calm_controls.size() << "\n";

    // Compute per-ply stats (T-5..T) across all 5 pure 0-tree observables
    static const char* obs_names[5] = {"trauma", "rho_csd", "tissue_tear", "wall_backpressure", "local_curl"};
    static const char* rel_labels[6] = {"T-5", "T-4", "T-3", "T-2", "T-1", "T"};
    auto get_obs = [](const ObsVec& o, int idx) -> double {
        switch (idx) {
            case 0: return o.trauma;
            case 1: return o.rho_csd;
            case 2: return o.tissue_tear;
            case 3: return o.wall_bp;
            default: return o.local_curl;
        }
    };

    StatSummary c_stat[5][6], ctrl_stat[5][6];
    double d_val[5][6], z_val[5][6];
    int n_col = static_cast<int>(collapses.size());
    int n_ctrl = static_cast<int>(calm_controls.size());

    for (int oi = 0; oi < 5; ++oi) {
        std::cout << "  " << std::setw(18) << obs_names[oi] << " |";
        for (int k = 0; k < 6; ++k) {
            std::vector<double> cv, kv;
            cv.reserve(n_col); kv.reserve(n_ctrl);
            for (const auto& tr : collapses) cv.push_back(get_obs(tr.obs[k], oi));
            for (const auto& cw : calm_controls) kv.push_back(get_obs(cw.obs[k], oi));
            c_stat[oi][k] = compute_stat(cv);
            ctrl_stat[oi][k] = compute_stat(kv);
            d_val[oi][k] = cohens_d(c_stat[oi][k], ctrl_stat[oi][k], n_col, n_ctrl);
            z_val[oi][k] = welch_z(c_stat[oi][k], ctrl_stat[oi][k], n_col, n_ctrl);
            std::cout << " " << rel_labels[k] << " d=" << std::showpos << std::setprecision(2) << d_val[oi][k] << std::noshowpos;
        }
        std::cout << "\n";
    }

    // Export blunder_shadow_study.json
    {
        std::string spath = out_dir + "/blunder_shadow_study.json";
        std::ofstream os(spath);
        os << "{\n"
           << "  \"core_focus\": \"STRICT NO-TREE (0-SEARCH) MODELS — pure present-field & cross-turn observables\",\n"
           << "  \"observer_model\": \"NoTree-v2-Full (W_COUNT=700, quantized int8)\",\n"
           << "  \"perspective_convention\": \"Collapsing (victim) side canonical frame across T-5..T with exact Z2 persistent field memory warm-started from max(0, T-7).\",\n"
           << "  \"pgn_source\": \"" << json_escape(pgn_path) << "\",\n"
           << "  \"pgn_games_total\": " << pgn_games.size() << ",\n"
           << "  \"pgn_games_parsed\": " << pgn_parsed_ok << ",\n"
           << "  \"pgn_collapses_used\": " << pgn_collapses << ",\n"
           << "  \"selfplay_games_mined\": " << sp_games << ",\n"
           << "  \"selfplay_checkmates\": " << sp_mates << ",\n"
           << "  \"selfplay_queen_losses\": " << sp_qloss << ",\n"
           << "  \"total_collapse_trajectories\": " << n_col << ",\n"
           << "  \"matched_calm_controls\": " << n_ctrl << ",\n"
           << "  \"relative_plies\": [\"T-5\",\"T-4\",\"T-3\",\"T-2\",\"T-1\",\"T\"],\n"
           << "  \"observables\": {\n";
        for (int oi = 0; oi < 5; ++oi) {
            os << "    \"" << obs_names[oi] << "\": [\n";
            for (int k = 0; k < 6; ++k) {
                os << "      {\"ply\":\"" << rel_labels[k] << "\""
                   << ",\"collapse_mean\":" << std::setprecision(6) << c_stat[oi][k].mean
                   << ",\"collapse_sd\":" << c_stat[oi][k].sd
                   << ",\"control_mean\":" << ctrl_stat[oi][k].mean
                   << ",\"control_sd\":" << ctrl_stat[oi][k].sd
                   << ",\"cohens_d\":" << d_val[oi][k]
                   << ",\"welch_z\":" << z_val[oi][k]
                   << "}" << (k < 5 ? ",\n" : "\n");
            }
            os << "    ]" << (oi < 4 ? ",\n" : "\n");
        }
        os << "  },\n  \"sample_trajectories\": [\n";
        int max_samples = std::min(n_col, 24);
        int written = 0;
        // Include all PGN collapses first, then top self-play examples up to 24
        for (int i = 0; i < n_col && written < max_samples; ++i) {
            if (written) os << ",\n";
            const auto& tr = collapses[i];
            os << "    {\"source\":\"" << tr.source << "\",\"label\":\"" << json_escape(tr.label)
               << "\",\"collapse_type\":\"" << tr.collapse_type
               << "\",\"victim_side\":" << tr.victim_side
               << ",\"collapse_ply\":" << tr.collapse_ply
               << ",\"trauma\":[";
            for (int k = 0; k < 6; ++k) os << (k ? "," : "") << std::setprecision(5) << tr.obs[k].trauma;
            os << "],\"rho_csd\":[";
            for (int k = 0; k < 6; ++k) os << (k ? "," : "") << std::setprecision(5) << tr.obs[k].rho_csd;
            os << "],\"tissue_tear\":[";
            for (int k = 0; k < 6; ++k) os << (k ? "," : "") << std::setprecision(5) << tr.obs[k].tissue_tear;
            os << "],\"wall_backpressure\":[";
            for (int k = 0; k < 6; ++k) os << (k ? "," : "") << std::setprecision(5) << tr.obs[k].wall_bp;
            os << "],\"local_curl\":[";
            for (int k = 0; k < 6; ++k) os << (k ? "," : "") << std::setprecision(5) << tr.obs[k].local_curl;
            os << "]}";
            ++written;
        }
        os << "\n  ]\n}\n";
    }

    // Export notree_v2_metrics.json
    {
        std::string mpath = out_dir + "/notree_v2_metrics.json";
        std::ofstream os(mpath);
        os << "{\n"
           << "  \"core_focus\": \"STRICT NO-TREE (0-SEARCH) MODELS — pure field coherence, wall back-pressure, and cross-turn tissue continuity without branching search trees\",\n"
           << "  \"model_name\": \"NoTree-Coherent-v2\",\n"
           << "  \"w_count\": " << W_COUNT << ",\n"
           << "  \"b64_length\": " << b64.size() << ",\n"
           << "  \"perft_verified\": true,\n"
           << "  \"perft_report\": \"" << json_escape(perft_report) << "\",\n"
           << "  \"generations\": " << NUM_GENS << ",\n"
           << "  \"pop_size\": " << POP_SIZE << ",\n"
           << "  \"threads_used\": " << num_threads << ",\n"
           << "  \"notree_v2_b64\": \"" << b64 << "\",\n"
           << "  \"genome_floats\": "; write_farr(os, best_theta.data(), W_COUNT, 6);
        os << ",\n  \"quantized_floats\": "; write_farr(os, q_floats.data(), W_COUNT, 6);
        os << ",\n  \"leak_base\": " << std::setprecision(6) << cd.leak_base
           << ",\n  \"leak_vec\": "; write_farr(os, cd.leak_vec, 8, 6);
        os << ",\n  \"xray\": " << cd.xray
           << ",\n  \"beta_mem\": " << cd.beta_mem
           << ",\n  \"w_tear\": " << cd.w_tear
           << ",\n  \"w_csd\": " << cd.w_csd
           << ",\n  \"w_wall_ray\": " << cd.w_wall_ray
           << ",\n  \"w_wall_pawn\": " << cd.w_wall_pawn
           << ",\n  \"w_wall_err\": " << cd.w_wall_err
           << ",\n  \"w_wall_king_corner\": " << cd.w_wall_king_corner
           << ",\n  \"w_mem_damp\": " << cd.w_mem_damp
           << ",\n  \"g_charges\": {\"P\":" << cd.g_charges[0] << ",\"N\":" << cd.g_charges[1]
           << ",\"B\":" << cd.g_charges[2] << ",\"R\":" << cd.g_charges[3]
           << ",\"Q\":" << cd.g_charges[4] << ",\"K\":" << cd.g_charges[5] << "}"
           << ",\n  \"g_ratios_vs_pawn\": {\"P\":" << cd.g_ratios[0] << ",\"N\":" << cd.g_ratios[1]
           << ",\"B\":" << cd.g_ratios[2] << ",\"R\":" << cd.g_ratios[3]
           << ",\"Q\":" << cd.g_ratios[4] << ",\"K\":" << cd.g_ratios[5] << "}"
           << ",\n  \"rho\": " << cd.mean_rho
           << ",\n  \"coh_residual\": " << cd.mean_coh_residual
           << ",\n  \"mean_wall_backpressure\": " << cd.mean_wall_bp
           << ",\n  \"mean_local_curl\": " << cd.mean_curl
           << ",\n  \"center_norm\": " << cd.center_norm
           << ",\n  \"corner_norm\": " << cd.corner_norm
           << ",\n  \"center_vs_corner_ratio\": " << cd.center_vs_corner_ratio
           << ",\n  \"quant_vs_float\": {\"max_abs_weight_err\":" << max_w_err
           << ",\"score_mae\":" << score_mae << ",\"score_corr\":" << score_corr << "}"
           << ",\n  \"tournament_results\": [\n";
        for (size_t i = 0; i < pairings.size(); ++i) {
            os << "    "; write_pair(os, pairings[i]);
            os << (i + 1 < pairings.size() ? ",\n" : "\n");
        }
        os << "  ],\n  \"generation_history\": [\n";
        for (size_t i = 0; i < history.size(); ++i) {
            const auto& gl = history[i];
            os << "    {\"gen\":" << gl.gen << ",\"mean_fit\":" << std::setprecision(6) << gl.mean_fit
               << ",\"mean_coherence\":" << gl.mean_coherence << ",\"val_crucible\":" << gl.val_crucible
               << ",\"mean_arena_mag\":" << gl.mean_arena_mag << ",\"diagnostics\":";
            write_diag(os, gl.diag);
            os << (i + 1 < history.size() ? "},\n" : "}\n");
        }
        os << "  ]\n}\n";
    }

    double total_s = std::chrono::duration<double>(std::chrono::steady_clock::now() - t_start).count();
    std::cout << "\nDone in " << std::fixed << std::setprecision(2) << total_s << "s.\n";
    return 0;
}
