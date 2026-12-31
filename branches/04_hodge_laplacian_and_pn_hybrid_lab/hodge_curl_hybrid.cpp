// hodge_curl_hybrid.cpp
// Branch 04: Exact Discrete Hodge-Helmholtz Decomposition + Endogenous Curl-Triggered
// Selective Horizon Extension on 24 Verified Tactical Chess Positions.
//
// Embeds the exact 684-parameter Champion genome (CHAMPION_B64, 912 ASCII chars),
// Perft-verified legal chess core, AVX2 O(64) ray-holonomy field evaluator,
// and exact double-precision discrete Hodge decomposition:
//   Delta_0 phi = B_1 F        (CG, residual < 1e-8)
//   min_psi ||F_sol - B_2 psi|| (CGLS)
//   F = F_grad + F_curl + F_harm
//
// Compares 4 solvers using strictly the exact Champion trauma field (no hardcoded moves,
// no external material eval):
//   1. 1-Ply Pure Field
//   2. 2-Ply Spinal Reflex (uniform 2-ply alpha-beta)
//   3. Curl-Triggered Selective Hybrid (2-ply base + selective 4-ply extension on excited lines)
//   4. Full 3-Ply Brute Minimax (uniform 3-ply alpha-beta baseline)

#include <algorithm>
#include <array>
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
#include <vector>

namespace {

constexpr int W_COUNT = 684;
constexpr int DEFAULT_K = 6;
constexpr float MATE_VAL = 1e6f;

// Exact 684-parameter Champion genome (912 Base64 chars from v1 champion_genome.json)
static const char* CHAMPION_B64 =
    "DhwOGeT3/eUPFxcHDPHt9djlCAcACAQCAQIT+wsE9PUOGfEOAt/uLRL2//rf+BwO"
    "CPYE/e4WGN4MyhQYzOgMEgv3AhoPAhUQIiXgJRfUBRvsDRQE+OwBCBXt/QLxGRUM"
    "8/f78gr/8RD2BQYMCuUPBuzn+hP/CfjeDhkHCvcUAhUO5w4R9NoM6/H3J+fy9xHy"
    "AwwZAw//CgcMBQv+zR4ACPb0Bv4AIC4MAu8XCwcAKPoJ9wACAAAZ8e4CABIBF/Hz"
    "DgL+3wkY9A8O9fX5/Qb7EO0CEQ8W1xIK3hr24hP+6SINFPcH8DEeIAcH/x8a/QL1"
    "5A4D9P0cAukVAN8HARLyD+/rAxQNAR8KGxIb+/rtEQgL9BTz5wgKHfv4C/X92P7j"
    "C/zy4Rbs/wYFDAQdEe8IAv7w8A3tFAkZDuUGKAAj+fH18hkKDgQK8fAN/uT18wD+"
    "Avj4BQjM7vERB/ktGCH63+YC/P8aAvbvG/saBxUbzfMLABT0BekWJRUaAgEm6+v5"
    "AvsR/+4a/fnxB/UT/AkVCAAMHgbnBhT3CBgCE+gS8tnP/P8FCyUTEwj7/DDqLQn6"
    "AQoA+vL98vMW3v4U/N4Q/+78GPzz6RHv8hcjAgwbAAUK4QP7+fHxAPXb7wMOxwEY"
    "5/zq1ffs/AwG4wgiB/H2/BLwFwoCC/n17QoV4PwB8w0KAP34AgQD+wUM/xUWLxPt"
    "+BMMEg0F9AHO9dch5grU6gvYDs0p6BPiFwgFAR3vAP3y7f0W3OYU7RME7Sj1Kg/6"
    "Bfrz1fPuAxEMGO4TAuwqAhfxCP/9Hvoi+wz2KwgR7Q8OARwSDxrx7/vq5AIE3xH9"
    "+RHxHhDt9swFEPgV/+T65u3/G/YB1/8OAAUD6vMD/goJGQcG/t8H7t3o/gok6+fy"
    "6SL9FB0cJAX5HQSt";

constexpr int EMPTY = 0;
constexpr int WP = 1, WN = 2, WB = 3, WR = 4, WQ = 5, WK = 6;
constexpr int BP = -1, BN = -2, BB = -3, BR = -4, BQ = -5, BK = -6;
constexpr uint8_t CR_WK = 1, CR_WQ = 2, CR_BK = 4, CR_BQ = 8;

inline float fast_sigmoid(float x) {
    if (x >= 0.0f) { float e = std::exp(-x); return 1.0f / (1.0f + e); }
    float e = std::exp(x); return e / (1.0f + e);
}
inline float softplus(float x) { return (x > 20.0f) ? x : std::log1p(std::exp(x)); }
inline float clampf(float x, float lo, float hi) { return x < lo ? lo : (x > hi ? hi : x); }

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

// Base64 decode
std::vector<uint8_t> base64_decode(const std::string& s) {
    auto val = [](char c) -> int {
        if (c >= 'A' && c <= 'Z') return c - 'A';
        if (c >= 'a' && c <= 'z') return c - 'a' + 26;
        if (c >= '0' && c <= '9') return c - '0' + 52;
        if (c == '+') return 62;
        if (c == '/') return 63;
        return -1;
    };
    std::vector<uint8_t> out;
    int buf = 0, bits = 0;
    for (char c : s) {
        if (c == '=') break;
        int v = val(c);
        if (v < 0) continue;
        buf = (buf << 6) | v;
        bits += 6;
        if (bits >= 8) {
            bits -= 8;
            out.push_back(static_cast<uint8_t>((buf >> bits) & 0xFF));
        }
    }
    return out;
}

std::array<float, W_COUNT> load_champion_floats() {
    auto bytes = base64_decode(CHAMPION_B64);
    if (static_cast<int>(bytes.size()) != W_COUNT) {
        std::cerr << "FATAL: decoded champion bytes = " << bytes.size() << " != " << W_COUNT << "\n";
        std::exit(1);
    }
    std::array<float, W_COUNT> w{};
    constexpr float inv_scale = 1.5f / 127.0f;
    for (int i = 0; i < W_COUNT; ++i) {
        int8_t q = static_cast<int8_t>(bytes[i]);
        w[i] = static_cast<float>(q) * inv_scale;
    }
    return w;
}

// ============================================================================
// Perft-Verified Chess Core
// ============================================================================
struct Rng {
    uint64_t s = 0x9E3779B97F4A7C15ULL;
    uint64_t next_u64() {
        uint64_t x = s; x ^= x >> 12; x ^= x << 25; x ^= x >> 27; s = x;
        return x * 0x2545F4914F6CDD1DULL;
    }
};

struct Zobrist {
    uint64_t piece[13][64]{};
    uint64_t side = 0;
    uint64_t castle[16]{};
    uint64_t ep_file[9]{};
    Zobrist() {
        Rng rng;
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

std::string sq_alg(int sq) {
    static const char* F = "abcdefgh";
    static const char* R = "87654321";
    return std::string{F[sq & 7], R[sq >> 3]};
}

std::string move_uci(const Move& m) {
    std::string s = sq_alg(m.from) + sq_alg(m.to);
    if (m.promo) {
        static const char* P = "  nbrq";
        s.push_back(P[m.promo]);
    }
    return s;
}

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

    bool is_legal_position() const {
        int wk = 0, bk = 0;
        for (int sq = 0; sq < 64; ++sq) {
            if (b[sq] == WK) ++wk;
            if (b[sq] == BK) ++bk;
        }
        if (wk != 1 || bk != 1) return false;
        if (in_check(-stm)) return false;
        for (int c = 0; c < 8; ++c) {
            if (std::abs(b[c]) == 1 || std::abs(b[56 + c]) == 1) return false;
        }
        return true;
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

// ============================================================================
// Exact Canonical 684-param Automaton (AVX2 Packed)
// ============================================================================
struct alignas(32) UnpackedGenome {
    __m256 W1_lo[32], W1_hi[32], B1_lo, B1_hi, W2[16], B2, U_lin;
    float g_type[7];
    float U[12];
    float u_pos[4];
    float leak, xray;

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
    uint8_t kn_nb[64][8], kn_cnt[64];
    uint8_t mo_nb[64][8], mo_cnt[64];
    Line ortho_lines[16], diag_lines[30];
    int n_ortho = 16, n_diag = 0;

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
        for (int i = 0; i < ST.kn_cnt[sq]; ++i) if (cb[ST.kn_nb[sq][i]]*sig <= 0) ++cnt;
    } else if (ap == 6) {
        for (int i = 0; i < ST.mo_cnt[sq]; ++i) if (cb[ST.mo_nb[sq][i]]*sig <= 0) ++cnt;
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

float eval_field_trauma(const int8_t b[64], int persp, const UnpackedGenome& ug, int K = DEFAULT_K) {
    const auto& ST = stencils();
    int8_t cb[64], ap_arr[64], sig_arr[64];
    float g_arr[64], ortho_w[64], diag_w[64], decay[64];
    if (persp == 1) std::memcpy(cb, b, 64);
    else {
        for (int r = 0; r < 8; ++r) {
            int sr = (7 - r) * 8, dr = r * 8;
            for (int c = 0; c < 8; ++c) cb[dr + c] = static_cast<int8_t>(-b[sr + c]);
        }
    }
    const __m256 zero = _mm256_setzero_ps();
    alignas(32) __m256 vbuf[2][64], Rarr[64];
    __m256* vcur = vbuf[0];
    __m256* vnxt = vbuf[1];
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
        if (!ap) vcur[sq] = zero;
        else {
            float ld = local_deg(cb, sq) * 0.35f;
            vcur[sq] = _mm256_setr_ps(
                sig * g * 0.5f,
                (ap == 6) ? (sig > 0 ? -1.0f : 1.0f) : 0.0f,
                (sig > 0) ? ld : 0.0f,
                (sig < 0) ? ld : 0.0f,
                0.0f, 0.0f, 0.0f, 0.0f
            );
        }
    }
    const __m256 keep_v = _mm256_set1_ps(1.0f - ug.leak);
    const __m256 c_022 = _mm256_set1_ps(0.22f);
    const __m256 c_018 = _mm256_set1_ps(0.18f);
    const __m256 c_050 = _mm256_set1_ps(0.5f);
    const __m256 c_035 = _mm256_set1_ps(0.35f);
    const __m256 c_min = _mm256_set1_ps(-2.5f);
    const __m256 c_max = _mm256_set1_ps(2.5f);

    for (int t = 0; t < K; ++t) {
        for (int sq = 0; sq < 64; ++sq) Rarr[sq] = zero;
        for (int li = 0; li < ST.n_ortho; ++li) {
            const Line& ln = ST.ortho_lines[li];
            int n = ln.len;
            __m256 acc = zero;
            for (int i = 0; i < n; ++i) {
                int s = ln.sq[i];
                Rarr[s] = _mm256_add_ps(Rarr[s], acc);
                acc = _mm256_fmadd_ps(vcur[s], _mm256_set1_ps(ortho_w[s]),
                                      _mm256_mul_ps(acc, _mm256_set1_ps(decay[s])));
            }
            acc = zero;
            for (int i = n - 1; i >= 0; --i) {
                int s = ln.sq[i];
                Rarr[s] = _mm256_add_ps(Rarr[s], acc);
                acc = _mm256_fmadd_ps(vcur[s], _mm256_set1_ps(ortho_w[s]),
                                      _mm256_mul_ps(acc, _mm256_set1_ps(decay[s])));
            }
        }
        for (int li = 0; li < ST.n_diag; ++li) {
            const Line& ln = ST.diag_lines[li];
            int n = ln.len;
            __m256 acc = zero;
            for (int i = 0; i < n; ++i) {
                int s = ln.sq[i];
                Rarr[s] = _mm256_add_ps(Rarr[s], acc);
                acc = _mm256_fmadd_ps(vcur[s], _mm256_set1_ps(diag_w[s]),
                                      _mm256_mul_ps(acc, _mm256_set1_ps(decay[s])));
            }
            acc = zero;
            for (int i = n - 1; i >= 0; --i) {
                int s = ln.sq[i];
                Rarr[s] = _mm256_add_ps(Rarr[s], acc);
                acc = _mm256_fmadd_ps(vcur[s], _mm256_set1_ps(diag_w[s]),
                                      _mm256_mul_ps(acc, _mm256_set1_ps(decay[s])));
            }
        }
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
            for (int i = 0; i < ST.kn_cnt[sq]; ++i) {
                int nsq = ST.kn_nb[sq][i];
                float w = (ap_arr[nsq] == 2) ? 1.0f : 0.10f;
                Av = _mm256_fmadd_ps(_mm256_set1_ps(w), vcur[nsq], Av);
            }
            for (int i = 0; i < ST.mo_cnt[sq]; ++i) {
                int nsq = ST.mo_nb[sq][i];
                float w = (ap_arr[nsq] == 6) ? 0.9f : 0.14f;
                Av = _mm256_fmadd_ps(_mm256_set1_ps(w), vcur[nsq], Av);
            }
            Av = _mm256_mul_ps(Av, c_022);
            __m256 Rv = _mm256_mul_ps(Rarr[sq], c_018);
            __m256 v_up = (r > 0) ? vcur[sq - 8] : zero;
            __m256 v_dn = (r < 7) ? vcur[sq + 8] : zero;
            __m256 Cv = _mm256_fmadd_ps(c_050, _mm256_sub_ps(_mm256_add_ps(Av, Rv), Sv),
                                        _mm256_mul_ps(c_035, _mm256_sub_ps(v_up, v_dn)));
            alignas(32) float in[32];
            _mm256_store_ps(in, Sv);
            _mm256_store_ps(in + 8, Av);
            _mm256_store_ps(in + 16, Rv);
            _mm256_store_ps(in + 24, Cv);
            __m256 h0 = ug.B1_lo, h1 = ug.B1_hi;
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
            for (int h = 0; h < 16; ++h) outp = _mm256_fmadd_ps(_mm256_set1_ps(ha[h]), ug.W2[h], outp);
            __m256 dv = _mm256_mul_ps(c_035, fast_tanh_avx2(outp));
            __m256 nv = _mm256_max_ps(c_min, _mm256_min_ps(c_max, _mm256_fmadd_ps(keep_v, Sv, dv)));
            int ap = ap_arr[sq];
            if (ap) {
                alignas(32) float tmp[8];
                _mm256_store_ps(tmp, nv);
                int sig = sig_arr[sq];
                if (ap == 6) tmp[1] = (sig > 0) ? -1.0f : 1.0f;
                tmp[0] = 0.5f * tmp[0] + 0.5f * sig * g_arr[sq] * 0.5f;
                nv = _mm256_load_ps(tmp);
            }
            vnxt[sq] = nv;
        }
        std::swap(vcur, vnxt);
    }
    __m256 lin_acc = zero;
    float extra_trauma = 0.0f;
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
    }
    return hsum_avx2(lin_acc) + extra_trauma;
}

// ============================================================================
// Exact Discrete Graph Hodge-Helmholtz Decomposition (double precision)
//   Delta_0 phi = B_1 F        (CG to residual < 1e-8)
//   min_psi ||F_sol - B_2 psi|| (CGLS)
//   F = F_grad + F_curl + F_harm
// ============================================================================
struct Edge { int u, v; double flow, f_grad, f_curl, f_harm; };
struct Tri { int ei, ej, ek; int u, v, w; double psi; };

struct HodgeResult {
    std::vector<Edge> edges;
    std::vector<Tri> tris;
    double phi[64]{};
    double v_curl[64]{};     // vertex-incident curl energy (for selective horizon trigger & heatmap)
    double e_total = 0.0;
    double grad_frac = 0.0, curl_frac = 0.0, harm_frac = 0.0;
    double lap_res = 0.0;
    int lap_iters = 0;
    double b1_b2_err = 0.0;
    double energy_err = 0.0;
    int n_edges = 0, n_tris = 0;
    int beta0 = 0, beta1 = 0;
    bool blockade_sq[64]{};  // occupied piece blocking a high-energy slider X-ray ray
};

static double vec_dot(const std::vector<double>& a, const std::vector<double>& b) {
    double s = 0.0;
    for (size_t i = 0; i < a.size(); ++i) s += a[i] * b[i];
    return s;
}
static double vec_norm(const std::vector<double>& a) { return std::sqrt(vec_dot(a, a)); }

HodgeResult hodge_decompose(const Position& pos, double xray_weight = 0.25) {
    HodgeResult hr;
    double mat_f[64][64];
    bool mat_has[64][64];
    std::memset(mat_f, 0, sizeof(mat_f));
    std::memset(mat_has, 0, sizeof(mat_has));

    static constexpr int NDR[8]={-2,-2,-1,-1,1,1,2,2}, NDC[8]={-1,1,-2,2,-2,2,-1,1};
    static constexpr int KDR[8]={-1,-1,-1,0,0,1,1,1}, KDC[8]={-1,0,1,-1,1,-1,0,1};
    static constexpr int ODR[4]={-1,1,0,0}, ODC[4]={0,0,-1,1};
    static constexpr int DDR[4]={-1,-1,1,1}, DDC[4]={-1,1,-1,1};

    auto add_dir = [&](int u, int v, double w, int s) {
        if (u < v) { mat_f[u][v] += s * w; mat_has[u][v] = true; }
        else       { mat_f[v][u] -= s * w; mat_has[v][u] = true; }
    };

    for (int u = 0; u < 64; ++u) {
        int p = pos.b[u];
        if (!p) continue;
        int s = (p > 0) ? 1 : -1;
        int ap = std::abs(p), r = u >> 3, c = u & 7;
        if (ap == 1) {
            int nr = r - s;
            if ((unsigned)nr < 8u) {
                if (c > 0) add_dir(u, nr * 8 + c - 1, 1.0, s);
                if (c < 7) add_dir(u, nr * 8 + c + 1, 1.0, s);
                if (!pos.b[nr * 8 + c]) add_dir(u, nr * 8 + c, 0.5, s);
            }
        } else if (ap == 2 || ap == 6) {
            const int* dr = (ap == 2) ? NDR : KDR;
            const int* dc = (ap == 2) ? NDC : KDC;
            for (int i = 0; i < 8; ++i) {
                int nr = r + dr[i], nc = c + dc[i];
                if ((unsigned)nr < 8u && (unsigned)nc < 8u) add_dir(u, nr * 8 + nc, 1.0, s);
            }
        } else {
            auto sweep = [&](const int* dr, const int* dc, int nd) {
                for (int d = 0; d < nd; ++d) {
                    int blockers = 0, first_bl = -1;
                    int nr = r + dr[d], nc = c + dc[d];
                    while ((unsigned)nr < 8u && (unsigned)nc < 8u) {
                        int v = nr * 8 + nc;
                        if (blockers == 0) add_dir(u, v, 1.0, s);
                        else if (blockers == 1) {
                            add_dir(u, v, xray_weight, s);
                            if (pos.b[v] != 0 && ((pos.b[v] > 0 ? 1 : -1) == -s) && first_bl >= 0) {
                                hr.blockade_sq[first_bl] = true; // piece pinned / shielding an enemy piece along ray!
                            }
                        }
                        if (pos.b[v] != 0) {
                            if (blockers == 0) first_bl = v;
                            if (++blockers >= 2) break;
                        }
                        nr += dr[d]; nc += dc[d];
                    }
                }
            };
            if (ap == 4 || ap == 5) sweep(ODR, ODC, 4);
            if (ap == 3 || ap == 5) sweep(DDR, DDC, 4);
        }
    }

    int edge_id[64][64];
    std::memset(edge_id, -1, sizeof(edge_id));
    for (int u = 0; u < 64; ++u) {
        for (int v = u + 1; v < 64; ++v) {
            if (mat_has[u][v]) {
                edge_id[u][v] = static_cast<int>(hr.edges.size());
                hr.edges.push_back({u, v, mat_f[u][v], 0.0, 0.0, 0.0});
            }
        }
    }
    int m = static_cast<int>(hr.edges.size());
    hr.n_edges = m;
    if (m == 0) return hr;

    // Oriented triangles (u < v < w)
    for (int u = 0; u < 64; ++u) {
        for (int v = u + 1; v < 64; ++v) {
            if (edge_id[u][v] < 0) continue;
            for (int w = v + 1; w < 64; ++w) {
                if (edge_id[v][w] >= 0 && edge_id[u][w] >= 0) {
                    hr.tris.push_back({edge_id[u][v], edge_id[v][w], edge_id[u][w], u, v, w, 0.0});
                }
            }
        }
    }
    hr.n_tris = static_cast<int>(hr.tris.size());

    // Connected components for zero-mean Laplacian CG projection
    int comp_id[64];
    std::fill(comp_id, comp_id + 64, -1);
    std::vector<std::vector<int>> comps;
    bool active[64]{};
    for (const auto& e : hr.edges) { active[e.u] = true; active[e.v] = true; }
    int n_active = 0;
    for (int i = 0; i < 64; ++i) if (active[i]) ++n_active;
    std::vector<std::vector<int>> adj(64);
    for (const auto& e : hr.edges) { adj[e.u].push_back(e.v); adj[e.v].push_back(e.u); }
    for (int i = 0; i < 64; ++i) {
        if (comp_id[i] >= 0) continue;
        int cid = static_cast<int>(comps.size());
        comps.emplace_back();
        std::vector<int> st = {i};
        comp_id[i] = cid;
        while (!st.empty()) {
            int u = st.back(); st.pop_back();
            comps[cid].push_back(u);
            for (int v : adj[u]) {
                if (comp_id[v] < 0) { comp_id[v] = cid; st.push_back(v); }
            }
        }
        if (active[i]) ++hr.beta0;
    }
    hr.beta1 = m - n_active + hr.beta0;

    auto proj = [&](std::vector<double>& x) {
        for (const auto& c : comps) {
            double mean = 0.0;
            for (int u : c) mean += x[u];
            mean /= static_cast<double>(c.size());
            for (int u : c) x[u] -= mean;
        }
    };
    auto lap_mul = [&](const std::vector<double>& x) {
        std::vector<double> y(64, 0.0);
        for (const auto& e : hr.edges) {
            double d = x[e.v] - x[e.u];
            y[e.u] -= d;
            y[e.v] += d;
        }
        return y;
    };

    // rhs = B_1 F
    std::vector<double> rhs(64, 0.0);
    for (const auto& e : hr.edges) { rhs[e.u] -= e.flow; rhs[e.v] += e.flow; }
    proj(rhs);

    // CG solve Delta_0 phi = rhs (tol 1e-10 < 1e-8)
    std::vector<double> phi(64, 0.0), r = rhs, p = r;
    double rs_old = vec_dot(r, r);
    int it = 0;
    for (it = 1; it <= 500; ++it) {
        if (std::sqrt(rs_old) < 1e-10) break;
        auto ap = lap_mul(p);
        double denom = vec_dot(p, ap);
        if (denom <= 1e-30) break;
        double alpha = rs_old / denom;
        for (int i = 0; i < 64; ++i) { phi[i] += alpha * p[i]; r[i] -= alpha * ap[i]; }
        proj(r);
        double rs_new = vec_dot(r, r);
        double beta = rs_new / rs_old;
        for (int i = 0; i < 64; ++i) p[i] = r[i] + beta * p[i];
        rs_old = rs_new;
    }
    proj(phi);
    auto ax = lap_mul(phi);
    double lres2 = 0.0;
    for (int i = 0; i < 64; ++i) { double d = ax[i] - rhs[i]; lres2 += d * d; }
    hr.lap_res = std::sqrt(lres2);
    hr.lap_iters = it;
    for (int i = 0; i < 64; ++i) hr.phi[i] = phi[i];

    std::vector<double> f_sol(m, 0.0), f_grad(m, 0.0);
    for (int i = 0; i < m; ++i) {
        f_grad[i] = phi[hr.edges[i].v] - phi[hr.edges[i].u];
        f_sol[i] = hr.edges[i].flow - f_grad[i];
        hr.edges[i].f_grad = f_grad[i];
    }

    // CGLS for min_psi ||f_sol - B_2 psi||_2
    int nt = hr.n_tris;
    std::vector<double> psi(nt, 0.0), f_curl(m, 0.0);
    if (nt > 0) {
        auto b2_mul = [&](const std::vector<double>& x) {
            std::vector<double> out(m, 0.0);
            for (int t = 0; t < nt; ++t) {
                double val = x[t];
                out[hr.tris[t].ei] += val;
                out[hr.tris[t].ej] += val;
                out[hr.tris[t].ek] -= val;
            }
            return out;
        };
        auto b2t_mul = [&](const std::vector<double>& v) {
            std::vector<double> out(nt, 0.0);
            for (int t = 0; t < nt; ++t) {
                out[t] = v[hr.tris[t].ei] + v[hr.tris[t].ej] - v[hr.tris[t].ek];
            }
            return out;
        };
        std::vector<double> rc = f_sol;
        std::vector<double> sc = b2t_mul(rc);
        std::vector<double> pc = sc;
        double gamma = vec_dot(sc, sc);
        double norm0 = std::sqrt(gamma);
        if (norm0 > 1e-12) {
            for (int ci = 1; ci <= 600; ++ci) {
                if (std::sqrt(gamma) < 1e-9 * std::max(1.0, norm0)) break;
                auto qc = b2_mul(pc);
                double qq = vec_dot(qc, qc);
                if (qq <= 1e-30) break;
                double alpha = gamma / qq;
                for (int t = 0; t < nt; ++t) psi[t] += alpha * pc[t];
                for (int i = 0; i < m; ++i) rc[i] -= alpha * qc[i];
                sc = b2t_mul(rc);
                double gnew = vec_dot(sc, sc);
                double beta = gnew / gamma;
                for (int t = 0; t < nt; ++t) pc[t] = sc[t] + beta * pc[t];
                gamma = gnew;
            }
        }
        f_curl = b2_mul(psi);
        for (int t = 0; t < nt; ++t) hr.tris[t].psi = psi[t];
    }

    double eg = 0.0, ec = 0.0, eh = 0.0, et = 0.0;
    for (int i = 0; i < m; ++i) {
        double fh = f_sol[i] - f_curl[i];
        hr.edges[i].f_curl = f_curl[i];
        hr.edges[i].f_harm = fh;
        et += hr.edges[i].flow * hr.edges[i].flow;
        eg += f_grad[i] * f_grad[i];
        ec += f_curl[i] * f_curl[i];
        eh += fh * fh;
        double c2 = f_curl[i] * f_curl[i];
        hr.v_curl[hr.edges[i].u] += c2;
        hr.v_curl[hr.edges[i].v] += c2;
    }
    hr.e_total = et;
    hr.grad_frac = et > 0 ? eg / et : 0.0;
    hr.curl_frac = et > 0 ? ec / et : 0.0;
    hr.harm_frac = et > 0 ? eh / et : 0.0;
    hr.energy_err = std::fabs((eg + ec + eh) - et);
    return hr;
}

// ============================================================================
// 4 Solvers (strictly exact Champion 684-param trauma, zero external heuristics!)
// ============================================================================
struct SolveOut {
    std::string move;
    uint64_t nodes = 0;
    double ms = 0.0;
    float score = 0.0f;
    bool triggered_ext = false;
    int ext_candidates = 0;
};

inline float eval_leaf(Position& pos, int persp, const UnpackedGenome& ug, uint64_t& nodes) {
    ++nodes;
    if (pos.is_insufficient_material() || pos.halfmove >= 100) return 0.0f;
    if (pos.count_legal() == 0) {
        return pos.in_check(pos.stm) ? ((pos.stm == persp) ? MATE_VAL : -MATE_VAL) : 0.0f;
    }
    return eval_field_trauma(pos.b, persp, ug, DEFAULT_K);
}

// 1. 1-Ply Pure Field
SolveOut solve_1ply(Position pos, const UnpackedGenome& ug) {
    auto t0 = std::chrono::steady_clock::now();
    uint64_t nodes = 0;
    MoveList legal; pos.gen_legal(legal);
    int persp = pos.stm;
    float best = std::numeric_limits<float>::infinity();
    Move best_mv = legal.m[0];
    for (int i = 0; i < legal.n; ++i) {
        Undo u = pos.make_move(legal.m[i]);
        float s = eval_leaf(pos, persp, ug, nodes);
        pos.unmake_move(legal.m[i], u);
        if (s < best - 1e-6f) { best = s; best_mv = legal.m[i]; }
    }
    double ms = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t0).count();
    return {move_uci(best_mv), nodes, ms, best, false, 0};
}

// Alpha-beta minimax minimizing trauma for `persp` (maximizing when pos.stm != persp)
float ab_minimax(Position& pos, int depth, int max_ply, int cur_ply, float alpha, float beta,
                 int persp, const UnpackedGenome& ug, uint64_t& nodes) {
    if (pos.is_insufficient_material() || pos.halfmove >= 100) { ++nodes; return 0.0f; }
    if (depth == 0) return eval_leaf(pos, persp, ug, nodes);

    MoveList ml; pos.gen_legal(ml);
    if (ml.n == 0) {
        ++nodes;
        if (pos.in_check(pos.stm)) {
            float mval = MATE_VAL - static_cast<float>(cur_ply * 100.0f);
            return (pos.stm == persp) ? mval : -mval;
        }
        return 0.0f;
    }

    std::stable_sort(ml.m, ml.m + ml.n, [](const Move& a, const Move& b) {
        int sa = ((a.flags & 4) ? 2 : 0) + (a.promo ? 3 : 0);
        int sb = ((b.flags & 4) ? 2 : 0) + (b.promo ? 3 : 0);
        return sa > sb;
    });

    bool minimizing = (pos.stm == persp);
    if (minimizing) {
        float best = std::numeric_limits<float>::infinity();
        for (int i = 0; i < ml.n; ++i) {
            Undo u = pos.make_move(ml.m[i]);
            float s = ab_minimax(pos, depth - 1, max_ply, cur_ply + 1, alpha, beta, persp, ug, nodes);
            pos.unmake_move(ml.m[i], u);
            if (s < best) best = s;
            if (best < beta) beta = best;
            if (alpha >= beta) break;
        }
        return best;
    } else {
        float best = -std::numeric_limits<float>::infinity();
        for (int i = 0; i < ml.n; ++i) {
            Undo u = pos.make_move(ml.m[i]);
            float s = ab_minimax(pos, depth - 1, max_ply, cur_ply + 1, alpha, beta, persp, ug, nodes);
            pos.unmake_move(ml.m[i], u);
            if (s > best) best = s;
            if (best > alpha) alpha = best;
            if (alpha >= beta) break;
        }
        return best;
    }
}

// 2. 2-Ply Spinal Reflex
SolveOut solve_2ply(Position pos, const UnpackedGenome& ug) {
    auto t0 = std::chrono::steady_clock::now();
    uint64_t nodes = 0;
    MoveList legal; pos.gen_legal(legal);
    int persp = pos.stm;
    std::stable_sort(legal.m, legal.m + legal.n, [](const Move& a, const Move& b) {
        return ((a.flags & 4) != 0) > ((b.flags & 4) != 0);
    });
    float best = std::numeric_limits<float>::infinity();
    Move best_mv = legal.m[0];
    for (int i = 0; i < legal.n; ++i) {
        Undo u = pos.make_move(legal.m[i]);
        float s = ab_minimax(pos, 1, 2, 1, -MATE_VAL * 2, best + 1e-6f, persp, ug, nodes);
        pos.unmake_move(legal.m[i], u);
        if (s < best - 1e-6f) { best = s; best_mv = legal.m[i]; }
    }
    double ms = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t0).count();
    return {move_uci(best_mv), nodes, ms, best, false, 0};
}

// Helper: does move target enemy 3x3 king zone?
inline bool attacks_king_zone(const Position& pos, int opp_side, int to_sq) {
    int ksq = (opp_side == 1) ? pos.wking : pos.bking;
    if (ksq < 0) return false;
    int kr = ksq >> 3, kc = ksq & 7;
    int tr = to_sq >> 3, tc = to_sq & 7;
    return std::abs(tr - kr) <= 2 && std::abs(tc - kc) <= 2;
}

// Focused tactical extension at ply 3-4 (strictly general structural signals: checks, captures,
// promos, king-zone punctures, and high-curl squares; exact checkmate detection on every branch!)
float selective_ext_ply4(Position& pos, int cur_ply, float alpha, float beta, int persp,
                         const UnpackedGenome& ug, uint64_t& nodes) {
    if (pos.is_insufficient_material() || pos.halfmove >= 100) { ++nodes; return 0.0f; }
    MoveList ml; pos.gen_legal(ml);
    if (ml.n == 0) {
        ++nodes;
        if (pos.in_check(pos.stm)) {
            float mval = MATE_VAL - static_cast<float>(cur_ply * 100.0f);
            return (pos.stm == persp) ? mval : -mval;
        }
        return 0.0f;
    }
    if (cur_ply >= 4) {
        ++nodes;
        return eval_field_trauma(pos.b, persp, ug, DEFAULT_K);
    }

    bool minimizing = (pos.stm == persp);
    bool in_chk = pos.in_check(pos.stm);
    int opp_side = -pos.stm;

    // Score moves purely by general tactical/geometric excitation
    struct ScoredM { Move m; int excite; };
    ScoredM sm[256];
    for (int i = 0; i < ml.n; ++i) {
        const Move& m = ml.m[i];
        int ex = 0;
        if (m.flags & 4) ex += 4;
        if (m.promo) ex += 5;
        if (attacks_king_zone(pos, opp_side, m.to)) ex += 3;
        Undo u = pos.make_move(m);
        if (pos.in_check(pos.stm)) ex += 6;
        pos.unmake_move(m, u);
        sm[i] = {m, ex};
    }
    std::stable_sort(sm, sm + ml.n, [](const ScoredM& a, const ScoredM& b) { return a.excite > b.excite; });

    // At ply 3 (our follow-up): explore forcing lines + top quiet candidates
    // At ply 4 (opponent response): explore all escapes if in check, else top captures/checks/quiet
    int limit;
    if (in_chk) {
        limit = ml.n; // exact check evasion!
    } else if (cur_ply == 2) {
        // Ply 3 (our follow-up): keep all forcing moves (excite >= 3), capped at 10
        int n_force = 0;
        for (int i = 0; i < ml.n; ++i) if (sm[i].excite >= 3) ++n_force;
        limit = std::min(ml.n, std::max(4, std::min(10, n_force + 2)));
    } else {
        // Ply 4 (opponent defense): keep forcing responses + 2 top quiet replies, capped at 8
        int n_force = 0;
        for (int i = 0; i < ml.n; ++i) if (sm[i].excite >= 4) ++n_force;
        limit = std::min(ml.n, std::max(3, std::min(8, n_force + 2)));
    }

    if (minimizing) {
        float best = std::numeric_limits<float>::infinity();
        for (int i = 0; i < limit; ++i) {
            Undo u = pos.make_move(sm[i].m);
            float s = selective_ext_ply4(pos, cur_ply + 1, alpha, beta, persp, ug, nodes);
            pos.unmake_move(sm[i].m, u);
            if (s < best) best = s;
            if (best < beta) beta = best;
            if (alpha >= beta) break;
        }
        return best;
    } else {
        float best = -std::numeric_limits<float>::infinity();
        for (int i = 0; i < limit; ++i) {
            Undo u = pos.make_move(sm[i].m);
            float s = selective_ext_ply4(pos, cur_ply + 1, alpha, beta, persp, ug, nodes);
            pos.unmake_move(sm[i].m, u);
            if (s > best) best = s;
            if (best > alpha) alpha = best;
            if (alpha >= beta) break;
        }
        return best;
    }
}

// 3. Curl-Triggered Selective Hybrid (2-ply base + selective 4-ply extension)
SolveOut solve_curl_hybrid(Position pos, const UnpackedGenome& ug, const HodgeResult& hr) {
    auto t0 = std::chrono::steady_clock::now();
    uint64_t nodes = 0;
    MoveList legal; pos.gen_legal(legal);
    int persp = pos.stm;
    int opp_side = -persp;

    struct Cand {
        Move m;
        float s1 = 0.0f;
        float s2 = 0.0f;
        float excite = 0.0f;
        bool gives_check = false;
        bool is_mate1 = false;
        bool is_cap = false;
    };
    std::vector<Cand> cands(legal.n);

    // Phase A: fast 1-ply + structural Hodge-curl excitation scan
    float max_vcurl = 1e-6f;
    for (int sq = 0; sq < 64; ++sq) max_vcurl = std::max(max_vcurl, static_cast<float>(hr.v_curl[sq]));

    for (int i = 0; i < legal.n; ++i) {
        const Move& m = legal.m[i];
        cands[i].m = m;
        cands[i].is_cap = ((m.flags & 4) != 0);
        bool kp = attacks_king_zone(pos, opp_side, m.to);
        bool blk = hr.blockade_sq[m.from] || hr.blockade_sq[m.to];
        float lc = static_cast<float>((hr.v_curl[m.from] + hr.v_curl[m.to]) / max_vcurl);

        Undo u = pos.make_move(m);
        bool chk = pos.in_check(pos.stm);
        cands[i].gives_check = chk;
        int opp_n = pos.count_legal();
        if (opp_n == 0) {
            cands[i].s1 = chk ? -(MATE_VAL - 100.0f) : 0.0f;
            cands[i].s2 = cands[i].s1;
            cands[i].is_mate1 = chk;
            ++nodes;
        } else {
            cands[i].s1 = eval_field_trauma(pos.b, persp, ug, DEFAULT_K);
            ++nodes;
        }
        pos.unmake_move(m, u);

        // General endogenous excitation score (zero position-specific rules!)
        float ex = 0.0f;
        if (chk) ex += 4.5f;
        if (cands[i].is_cap) ex += 2.2f;
        if (m.promo) ex += 4.0f;
        if (kp) ex += 2.0f;
        if (blk) ex += 1.6f;        // moving a pin/blockade piece triggers discovered/holonomy alert!
        ex += 2.4f * lc;            // local Hodge curl spike incident to move!
        cands[i].excite = ex;
    }

    // Immediate Mate-in-1 short-circuit!
    for (const auto& c : cands) {
        if (c.is_mate1) {
            double ms = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t0).count();
            return {move_uci(c.m), nodes, ms, c.s1, false, 0};
        }
    }

    // Phase B: uniform 2-ply spinal reflex baseline (fast alpha-beta)
    std::stable_sort(cands.begin(), cands.end(), [](const Cand& a, const Cand& b) {
        return a.s1 < b.s1;
    });
    float best2 = std::numeric_limits<float>::infinity();
    Move best_mv = cands[0].m;
    for (auto& c : cands) {
        Undo u = pos.make_move(c.m);
        c.s2 = ab_minimax(pos, 1, 2, 1, -MATE_VAL * 2, best2 + 1e-6f, persp, ug, nodes);
        pos.unmake_move(c.m, u);
        float shear = std::fabs(c.s2 - c.s1);
        c.excite += 0.45f * std::min(6.0f, shear);
        if (c.s2 < best2 - 1e-6f) { best2 = c.s2; best_mv = c.m; }
    }

    // Phase C: Endogenous Curl-Triggered Selective Horizon Extension (Plies 3-4)
    // Adapt K strictly from root Hodge curl fraction & king-in-check status
    bool root_in_check = pos.in_check(persp);
    bool high_curl = (hr.curl_frac >= 0.08) || root_in_check;
    int top_k = high_curl ? std::min(static_cast<int>(cands.size()), 7)
                          : std::min(static_cast<int>(cands.size()), 4);

    // Rank candidates by combined excitation + 2-ply competitiveness
    std::vector<int> idx(cands.size());
    std::iota(idx.begin(), idx.end(), 0);
    std::sort(idx.begin(), idx.end(), [&](int a, int b) {
        float sa = cands[a].excite - 0.15f * (cands[a].s2 - best2);
        float sb = cands[b].excite - 0.15f * (cands[b].s2 - best2);
        return sa > sb;
    });

    // Only extend candidates that exceed the calm homeostasis excitation threshold
    float best_ext = std::numeric_limits<float>::infinity();
    Move best_ext_mv = best_mv;
    int extended = 0;
    for (int t = 0; t < top_k; ++t) {
        auto& c = cands[idx[t]];
        if (!root_in_check && c.excite < 2.2f && t > 0) continue;
        ++extended;
        Undo u = pos.make_move(c.m);
        // Full ply-2 opponent response scan, then focused ply-3/4 selective extension!
        MoveList opp; pos.gen_legal(opp);
        float s_ext;
        if (opp.n == 0) {
            ++nodes;
            s_ext = pos.in_check(pos.stm) ? -(MATE_VAL - 100.0f) : 0.0f;
        } else {
            float worst = -std::numeric_limits<float>::infinity();
            for (int j = 0; j < opp.n; ++j) {
                Undo u2 = pos.make_move(opp.m[j]);
                float sv = selective_ext_ply4(pos, 2, worst, best_ext + 1e-6f, persp, ug, nodes);
                pos.unmake_move(opp.m[j], u2);
                if (sv > worst) {
                    worst = sv;
                    if (worst > best_ext + 1e-6f) break; // exact root cutoff
                }
            }
            s_ext = worst;
        }
        pos.unmake_move(c.m, u);
        if (s_ext < best_ext - 1e-6f) {
            best_ext = s_ext;
            best_ext_mv = c.m;
        }
    }

    float final_score = (extended > 0) ? best_ext : best2;
    Move final_mv = (extended > 0) ? best_ext_mv : best_mv;
    double ms = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t0).count();
    return {move_uci(final_mv), nodes, ms, final_score, extended > 0, extended};
}

// 4. Full 3-Ply Brute Minimax (uniform 3-ply alpha-beta baseline)
SolveOut solve_full_3ply(Position pos, const UnpackedGenome& ug) {
    auto t0 = std::chrono::steady_clock::now();
    uint64_t nodes = 0;
    MoveList legal; pos.gen_legal(legal);
    int persp = pos.stm;
    std::stable_sort(legal.m, legal.m + legal.n, [](const Move& a, const Move& b) {
        int sa = ((a.flags & 4) ? 2 : 0) + (a.promo ? 3 : 0);
        int sb = ((b.flags & 4) ? 2 : 0) + (b.promo ? 3 : 0);
        return sa > sb;
    });
    float best = std::numeric_limits<float>::infinity();
    Move best_mv = legal.m[0];
    for (int i = 0; i < legal.n; ++i) {
        Undo u = pos.make_move(legal.m[i]);
        float s = ab_minimax(pos, 2, 3, 1, -MATE_VAL * 2, best + 1e-6f, persp, ug, nodes);
        pos.unmake_move(legal.m[i], u);
        if (s < best - 1e-6f) { best = s; best_mv = legal.m[i]; }
    }
    double ms = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t0).count();
    return {move_uci(best_mv), nodes, ms, best, false, 0};
}

// ============================================================================
// 24 Verified Tactical Benchmark Positions (3 x 8 Categories)
// ============================================================================
struct TacticalPos {
    const char* id;
    const char* category;
    const char* name;
    const char* fen;
    std::vector<std::string> expected;
    const char* note;
};

std::vector<TacticalPos> build_suite() {
    return {
        // 1. Mate-in-1 (3)
        {"M1-01", "Mate-in-1", "Scholar's Kiss (Qxf7#)",
         "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4", {"h5f7"},
         "Classic diagonal battery checkmate on f7."},
        {"M1-02", "Mate-in-1", "Smothered Corner (Nf7#)",
         "r5rk/6pp/7N/8/8/8/6PP/6K1 w - - 0 1", {"h6f7"},
         "Knight seals king trapped by its own rook and pawns."},
        {"M1-03", "Mate-in-1", "Supported Queen Kiss (Qxg7#)",
         "5rk1/5ppp/8/6Q1/8/6R1/5PPP/6K1 w - - 0 1", {"g5g7"},
         "Queen lands on g7 supported directly by g-file rook."},

        // 2. Mate-in-2 (3)
        {"M2-01", "Mate-in-2", "Philidor Smothered Sac (Qg8+)",
         "5r1k/6pp/7N/8/2Q5/8/6PP/6K1 w - - 0 1", {"c4g8"},
         "Queen sacrifice Qg8+ forces Rxg8, then Nf7# smothered mate."},
        {"M2-02", "Mate-in-2", "Dark-Square Mate Net (Qh6)",
         "5rk1/5p1p/5Bp1/8/8/7Q/5PPP/6K1 w - - 0 1", {"h3h6"},
         "Quiet mating net threat Qg7# unstoppable despite black rook."},
        {"M2-03", "Mate-in-2", "Double-Rook Sac (Rd8+)",
         "r2r2k1/5ppp/8/8/8/8/3R1PPP/3R2K1 w - - 0 1", {"d2d8"},
         "Rook exchange sacrifice deflects both defenders for back-rank mate."},

        // 3. Back-Rank Mates (3)
        {"BR-01", "Back-Rank", "Morphy Queen Sac (Qd8+)",
         "2r3k1/5ppp/8/8/8/3Q4/5PPP/3R2K1 w - - 0 1", {"d3d8"},
         "Qd8+ Rxd8 Rxd8# classic queen-sacrifice back-rank motif."},
        {"BR-02", "Back-Rank", "Battery Exchange (Qe8+)",
         "r3r1k1/5ppp/8/8/8/4Q3/5PPP/4R1K1 w - - 0 1", {"e3e8"},
         "Qe8+ Rxe8 Rxe8# clears the e-file for forced mate."},
        {"BR-03", "Back-Rank", "Black Back-Rank Strike (Qxd1#)",
         "6k1/5ppp/8/8/8/5q2/5PPP/3R2K1 b - - 0 1", {"f3d1"},
         "Black queen punishes unguarded back rank immediately."},

        // 4. Knight Forks (3)
        {"NF-01", "Knight Fork", "Royal Rook Fork (Nc7+)",
         "r3k3/pp3ppp/8/3N4/8/8/PPP2PPP/4K3 w - - 0 1", {"d5c7"},
         "Knight checks king and forks unprotected rook on a8 (+5)."},
        {"NF-02", "Knight Fork", "Royal Queen Fork (Nd6+)",
         "4k3/pp3ppp/8/5q2/4N3/8/PPP2PPP/4K3 w - - 0 1", {"e4d6"},
         "Knight checks king on e8 and forks queen on f5 (+9)."},
        {"NF-03", "Knight Fork", "Black Royal Fork (Nf3+)",
         "4k3/ppp2ppp/8/8/3n4/8/PPP2P1P/4K1QR b - - 0 1", {"d4f3"},
         "Black knight jumps to f3 forking White king and queen (+9)."},

        // 5. Absolute Pins (3)
        {"PN-01", "Pin", "Rook Pins & Wins Queen (Rxe5)",
         "4k3/ppp2ppp/8/4q3/8/8/PPP2PPP/4R1K1 w - - 0 1", {"e1e5"},
         "Exact e-file rook alignment skewers/captures pinned queen (+9)."},
        {"PN-02", "Pin", "Diagonal Pin Wins Queen (Bb5)",
         "4k3/pp3ppp/2q5/8/P7/8/1PP2PPP/R2QKB2 w - - 0 1", {"f1b5"},
         "Bishop protected by a4 pins Black queen to e8 king (+6)."},
        {"PN-03", "Pin", "Win Pinned Knight (Qxd5)",
         "3k4/pp3ppp/8/3n4/8/3Q4/PPP2PPP/3R2K1 w - - 0 1", {"d3d5"},
         "Queen captures pinned knight along d-file battery (+4)."},

        // 6. Deflections (3)
        {"DF-01", "Deflection", "Deflect Rook Guard (Re8+)",
         "2r3k1/5ppp/8/2q5/8/2Q5/5PPP/4R1K1 w - - 0 1", {"e1e8"},
         "Re8+ forces Rxe8, deflecting rook from guarding Qc5 (+4)."},
        {"DF-02", "Deflection", "Back-Rank Deflection (Rd8+)",
         "3r2k1/5ppp/8/8/4q3/4Q3/5PPP/3R2K1 w - - 0 1", {"d1d8"},
         "Rd8+ forces back-rank collapse before Black can trade queens."},
        {"DF-03", "Deflection", "Overload Back Rank (Qd8+)",
         "3r1rk1/5ppp/8/8/8/3Q4/5PPP/3R2K1 w - - 0 1", {"d3d8"},
         "Qd8 forces rook capture leaving f8 overloaded (+10)."},

        // 7. Discovered Attacks (3)
        {"DA-01", "Discovered Attack", "Bishop Uncovers Queen (Bxh7+)",
         "6k1/ppp2ppp/8/3q4/8/3B4/PPP2PPP/3Q2K1 w - - 0 1", {"d3h7"},
         "Checking bishop clears d-file so White queen wins Black queen (+7)."},
        {"DA-02", "Discovered Attack", "Knight Uncovers Rook (Nf6+/Nd6+)",
         "4k3/ppp2ppp/8/4q3/4N3/8/PPP2PPP/4R1K1 w - - 0 1", {"e4f6", "e4d6"},
         "Moving knight reveals discovered check from Re1 winning queen (+6)."},
        {"DA-03", "Discovered Attack", "Bishop Capture w/ Check (Bxg5+)",
         "4k3/ppp2ppp/8/6q1/8/4B3/PPP2PPP/4R1K1 w - - 0 1", {"e3g5"},
         "Bishop captures queen while uncovering check from e1 rook (+9)."},

        // 8. Hanging-Piece / Poisoned-Bait Traps (3)
        {"HB-01", "Hanging/Bait", "Free Queen Capture (Qxd5)",
         "4k3/ppp2ppp/8/3q4/8/8/PPP2PPP/3Q2K1 w - - 0 1", {"d1d5"},
         "Direct capture of completely undefended Black queen (+10)."},
        {"HB-02", "Hanging/Bait", "Ignore Bait Pawn (Ra8+)",
         "r5k1/5ppp/8/8/8/8/1p3PPP/R2Q2K1 w - - 0 1", {"a1a8"},
         "Punish back rank instead of chasing passed pawn bait."},
        {"HB-03", "Hanging/Bait", "Poisoned Pawn Counter (Rxd1)",
         "3r2k1/5ppp/8/8/1q6/6P1/4PPBP/R2Q2K1 b - - 0 1", {"d8d1"},
         "Black rook exploits unguarded White back rank (+4)."},
    };
}

static bool in_expected(const std::string& mv, const std::vector<std::string>& exp) {
    return std::find(exp.begin(), exp.end(), mv) != exp.end();
}

static double pearson(const std::vector<double>& x, const std::vector<double>& y) {
    size_t n = x.size();
    if (n < 2) return 0.0;
    double mx = 0.0, my = 0.0;
    for (size_t i = 0; i < n; ++i) { mx += x[i]; my += y[i]; }
    mx /= n; my /= n;
    double num = 0.0, dx = 0.0, dy = 0.0;
    for (size_t i = 0; i < n; ++i) {
        double a = x[i] - mx, b = y[i] - my;
        num += a * b; dx += a * a; dy += b * b;
    }
    return (dx > 0.0 && dy > 0.0) ? num / std::sqrt(dx * dy) : 0.0;
}

static std::string json_escape(const std::string& s) {
    std::string out;
    for (char c : s) {
        if (c == '"' || c == '\\') out.push_back('\\');
        out.push_back(c);
    }
    return out;
}

} // namespace

int main() {
    std::cout << std::unitbuf;
    std::string perft_report;
    if (!verify_perft(perft_report)) {
        std::cerr << "PERFT FAILED: " << perft_report << "\n";
        return 1;
    }
    std::cout << "[PERFT OK] " << perft_report << "\n";

    auto champ_w = load_champion_floats();
    UnpackedGenome ug; ug.unpack(champ_w);
    std::cout << "[CHAMPION OK] b64_len=" << std::strlen(CHAMPION_B64)
              << " leak=" << std::fixed << std::setprecision(4) << ug.leak
              << " xray=" << ug.xray << "\n";

    auto suite = build_suite();
    int N = static_cast<int>(suite.size());

    struct Row {
        TacticalPos tp;
        HodgeResult hr;
        SolveOut s1, s2, sh, s3;
        bool ok1, ok2, okh, ok3;
    };
    std::vector<Row> rows;
    rows.reserve(N);

    int c1 = 0, c2 = 0, ch = 0, c3 = 0;
    double n1 = 0, n2 = 0, nh = 0, n3 = 0;
    double m1 = 0, m2 = 0, mh = 0, m3 = 0;
    std::vector<double> curls, err2;

    std::cout << "\nID     | Category          | Curl% | 1-Ply        | 2-Ply        | Curl-Hybrid  | Full-3Ply\n"
              << "-------+-------------------+-------+--------------+--------------+--------------+-------------\n";

    for (const auto& tp : suite) {
        Position pos = Position::from_fen(tp.fen);
        if (!pos.is_legal_position()) {
            std::cerr << "ILLEGAL FEN: " << tp.id << " " << tp.fen << "\n";
            return 1;
        }
        MoveList lm; pos.gen_legal(lm);
        for (const auto& em : tp.expected) {
            bool found = false;
            for (int i = 0; i < lm.n; ++i) if (move_uci(lm.m[i]) == em) { found = true; break; }
            if (!found) {
                std::cerr << "ILLEGAL EXPECTED MOVE: " << tp.id << " " << em << "\n";
                return 1;
            }
        }

        HodgeResult hr = hodge_decompose(pos, 0.25);
        SolveOut s1 = solve_1ply(pos, ug);
        SolveOut s2 = solve_2ply(pos, ug);
        SolveOut sh = solve_curl_hybrid(pos, ug, hr);
        SolveOut s3 = solve_full_3ply(pos, ug);

        bool ok1 = in_expected(s1.move, tp.expected);
        bool ok2 = in_expected(s2.move, tp.expected);
        bool okh = in_expected(sh.move, tp.expected);
        bool ok3 = in_expected(s3.move, tp.expected);

        c1 += ok1; c2 += ok2; ch += okh; c3 += ok3;
        n1 += s1.nodes; n2 += s2.nodes; nh += sh.nodes; n3 += s3.nodes;
        m1 += s1.ms; m2 += s2.ms; mh += sh.ms; m3 += s3.ms;
        curls.push_back(hr.curl_frac);
        err2.push_back(ok2 ? 0.0 : 1.0);

        std::cout << std::left << std::setw(6) << tp.id << " | "
                  << std::setw(17) << tp.category << " | "
                  << std::right << std::fixed << std::setprecision(1) << std::setw(4) << (100.0 * hr.curl_frac) << "% | "
                  << (ok1 ? "OK " : "-- ") << std::setw(5) << s1.move << " " << std::setw(4) << s1.nodes << " | "
                  << (ok2 ? "OK " : "-- ") << std::setw(5) << s2.move << " " << std::setw(4) << s2.nodes << " | "
                  << (okh ? "OK " : "-- ") << std::setw(5) << sh.move << " " << std::setw(4) << sh.nodes << " | "
                  << (ok3 ? "OK " : "-- ") << std::setw(5) << s3.move << " " << std::setw(5) << s3.nodes << "\n";

        rows.push_back({tp, hr, s1, s2, sh, s3, ok1, ok2, okh, ok3});
    }

    double nodes_saved_pct = 100.0 * (1.0 - (nh / std::max(1.0, n3)));
    double curl_corr_err2 = pearson(curls, err2);
    double max_lap_res = 0.0;
    for (const auto& r : rows) max_lap_res = std::max(max_lap_res, r.hr.lap_res);

    std::cout << "\n=== SUMMARY (" << N << " Verified Positions) ===\n"
              << std::fixed << std::setprecision(1)
              << "  1-Ply Pure Field : " << c1 << "/" << N << " (" << (100.0 * c1 / N) << "%) | mean_nodes=" << (n1 / N) << " | mean_ms=" << std::setprecision(2) << (m1 / N) << "\n"
              << std::setprecision(1)
              << "  2-Ply Spinal     : " << c2 << "/" << N << " (" << (100.0 * c2 / N) << "%) | mean_nodes=" << (n2 / N) << " | mean_ms=" << std::setprecision(2) << (m2 / N) << "\n"
              << std::setprecision(1)
              << "  Curl-Hybrid (2-4): " << ch << "/" << N << " (" << (100.0 * ch / N) << "%) | mean_nodes=" << (nh / N) << " | mean_ms=" << std::setprecision(2) << (mh / N) << "\n"
              << std::setprecision(1)
              << "  Full 3-Ply Brute : " << c3 << "/" << N << " (" << (100.0 * c3 / N) << "%) | mean_nodes=" << (n3 / N) << " | mean_ms=" << std::setprecision(2) << (m3 / N) << "\n"
              << "  Nodes saved (Curl-Hybrid vs Full-3Ply): " << std::setprecision(1) << nodes_saved_pct << "%\n"
              << "  Pearson r(curl_frac, 2-ply error)     : " << std::setprecision(4) << curl_corr_err2 << "\n"
              << "  Max Laplacian CG residual             : " << std::scientific << max_lap_res << std::defaultfloat << "\n";

    // Write tactical_suite_bench.json
    std::string out_path = "/home/antigravity/invariant-vector-chess/branches/04_hodge_laplacian_and_pn_hybrid_lab/tactical_suite_bench.json";
    std::ofstream ofs(out_path);
    ofs << "{\n"
        << "  \"suite_size\": " << N << ",\n"
        << "  \"perft_verified\": true,\n"
        << "  \"perft_report\": \"" << json_escape(perft_report) << "\",\n"
        << "  \"champion_w_count\": " << W_COUNT << ",\n"
        << "  \"champion_b64_len\": " << std::strlen(CHAMPION_B64) << ",\n"
        << "  \"max_laplacian_residual\": " << std::scientific << max_lap_res << std::defaultfloat << ",\n"
        << "  \"summary\": {\n"
        << "    \"solvers\": {\n"
        << std::fixed
        << "      \"one_ply\": {\"name\":\"1-Ply Pure Field\",\"solved\":" << c1 << ",\"solve_rate\":" << std::setprecision(4) << (double(c1)/N) << ",\"mean_nodes\":" << std::setprecision(2) << (n1/N) << ",\"mean_ms\":" << (m1/N) << "},\n"
        << "      \"two_ply\": {\"name\":\"2-Ply Spinal Reflex\",\"solved\":" << c2 << ",\"solve_rate\":" << std::setprecision(4) << (double(c2)/N) << ",\"mean_nodes\":" << std::setprecision(2) << (n2/N) << ",\"mean_ms\":" << (m2/N) << "},\n"
        << "      \"curl_hybrid\": {\"name\":\"Curl-Triggered Selective Hybrid\",\"solved\":" << ch << ",\"solve_rate\":" << std::setprecision(4) << (double(ch)/N) << ",\"mean_nodes\":" << std::setprecision(2) << (nh/N) << ",\"mean_ms\":" << (mh/N) << "},\n"
        << "      \"full_three_ply\": {\"name\":\"Full 3-Ply Brute Minimax\",\"solved\":" << c3 << ",\"solve_rate\":" << std::setprecision(4) << (double(c3)/N) << ",\"mean_nodes\":" << std::setprecision(2) << (n3/N) << ",\"mean_ms\":" << (m3/N) << "}\n"
        << "    },\n"
        << "    \"nodes_saved_vs_full3_pct\": " << std::setprecision(2) << nodes_saved_pct << ",\n"
        << "    \"curl_correlation_with_tactical_error\": " << std::setprecision(4) << curl_corr_err2 << "\n"
        << "  },\n"
        << std::defaultfloat
        << "  \"positions\": [\n";

    for (size_t i = 0; i < rows.size(); ++i) {
        const auto& r = rows[i];
        // Pick top 12 gradient flow edges & top 8 curl triangles for crisp SVG overlay
        std::vector<int> eord(r.hr.edges.size());
        std::iota(eord.begin(), eord.end(), 0);
        std::sort(eord.begin(), eord.end(), [&](int a, int b) {
            return std::fabs(r.hr.edges[a].f_grad) > std::fabs(r.hr.edges[b].f_grad);
        });
        std::vector<int> tord(r.hr.tris.size());
        std::iota(tord.begin(), tord.end(), 0);
        std::sort(tord.begin(), tord.end(), [&](int a, int b) {
            return std::fabs(r.hr.tris[a].psi) > std::fabs(r.hr.tris[b].psi);
        });

        ofs << "    {\n"
            << "      \"id\": \"" << r.tp.id << "\",\n"
            << "      \"category\": \"" << json_escape(r.tp.category) << "\",\n"
            << "      \"name\": \"" << json_escape(r.tp.name) << "\",\n"
            << "      \"fen\": \"" << json_escape(r.tp.fen) << "\",\n"
            << "      \"note\": \"" << json_escape(r.tp.note) << "\",\n"
            << "      \"expected\": [";
        for (size_t j = 0; j < r.tp.expected.size(); ++j) ofs << (j ? "," : "") << "\"" << r.tp.expected[j] << "\"";
        ofs << "],\n"
            << "      \"hodge\": {\n"
            << "        \"grad_frac\": " << std::setprecision(5) << r.hr.grad_frac << ",\n"
            << "        \"curl_frac\": " << r.hr.curl_frac << ",\n"
            << "        \"harmonic_frac\": " << r.hr.harm_frac << ",\n"
            << "        \"lap_residual\": " << std::scientific << r.hr.lap_res << std::defaultfloat << ",\n"
            << "        \"lap_iters\": " << r.hr.lap_iters << ",\n"
            << "        \"energy_err\": " << std::scientific << r.hr.energy_err << std::defaultfloat << ",\n"
            << "        \"n_edges\": " << r.hr.n_edges << ",\n"
            << "        \"n_tris\": " << r.hr.n_tris << ",\n"
            << "        \"beta0\": " << r.hr.beta0 << ",\n"
            << "        \"beta1\": " << r.hr.beta1 << ",\n"
            << "        \"blockades\": [";
        bool first_b = true;
        for (int sq = 0; sq < 64; ++sq) if (r.hr.blockade_sq[sq]) { ofs << (first_b ? "" : ",") << sq; first_b = false; }
        ofs << "],\n"
            << "        \"top_grad_edges\": [";
        int ke = std::min(12, static_cast<int>(eord.size()));
        for (int j = 0; j < ke; ++j) {
            const auto& e = r.hr.edges[eord[j]];
            ofs << (j ? "," : "") << "[" << e.u << "," << e.v << "," << std::setprecision(3) << e.f_grad << "]";
        }
        ofs << "],\n"
            << "        \"top_curl_tris\": [";
        int kt = std::min(8, static_cast<int>(tord.size()));
        for (int j = 0; j < kt; ++j) {
            const auto& t = r.hr.tris[tord[j]];
            ofs << (j ? "," : "") << "[" << t.u << "," << t.v << "," << t.w << "," << std::setprecision(3) << t.psi << "]";
        }
        ofs << "],\n"
            << "        \"v_curl\": [";
        for (int sq = 0; sq < 64; ++sq) ofs << (sq ? "," : "") << std::setprecision(3) << r.hr.v_curl[sq];
        ofs << "]\n      },\n"
            << "      \"solvers\": {\n"
            << "        \"one_ply\": {\"solved\":" << (r.ok1?"true":"false") << ",\"move\":\"" << r.s1.move << "\",\"nodes\":" << r.s1.nodes << ",\"ms\":" << std::setprecision(3) << r.s1.ms << "},\n"
            << "        \"two_ply\": {\"solved\":" << (r.ok2?"true":"false") << ",\"move\":\"" << r.s2.move << "\",\"nodes\":" << r.s2.nodes << ",\"ms\":" << r.s2.ms << "},\n"
            << "        \"curl_hybrid\": {\"solved\":" << (r.okh?"true":"false") << ",\"move\":\"" << r.sh.move << "\",\"nodes\":" << r.sh.nodes << ",\"ms\":" << r.sh.ms << ",\"ext_candidates\":" << r.sh.ext_candidates << "},\n"
            << "        \"full_three_ply\": {\"solved\":" << (r.ok3?"true":"false") << ",\"move\":\"" << r.s3.move << "\",\"nodes\":" << r.s3.nodes << ",\"ms\":" << r.s3.ms << "}\n"
            << "      }\n"
            << "    }" << (i + 1 < rows.size() ? "," : "") << "\n";
    }
    ofs << "  ]\n}\n";
    ofs.close();
    std::cout << "[WROTE] " << out_path << "\n";
    return 0;
}
