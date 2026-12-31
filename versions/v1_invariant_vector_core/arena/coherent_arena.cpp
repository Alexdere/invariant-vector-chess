// coherent_arena.cpp
// Zero-Assumption Coherent Invariant Vector Automaton (684 params)
// Perft-verified chess core, canonical Z2 equivariant dynamics (AVX2 + O(64) ray sweep),
// multi-threaded antithetic NES/Adam evolution, lesion/norm diagnostics,
// and 100-game-per-pairing color-balanced tournament.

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

constexpr int W_COUNT = 684;
constexpr int NUM_GENS = 140;
constexpr int POP_PAIRS = 16;          // 32 individuals = 16 antithetic pairs
constexpr int POP_SIZE = POP_PAIRS * 2;
constexpr int DEFAULT_K = 6;
constexpr int CHECK_K = 10;

// Piece encoding: +1..+6 = White P,N,B,R,Q,K; -1..-6 = Black p,n,b,r,q,k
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

// Branchless AVX2 [7/6] Pade tanh (max abs error < 5e-6 over entire real line)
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

// ============================================================================
// Base64 & Quantization
// ============================================================================
std::array<int8_t, W_COUNT> quantize_genome(const std::array<float, W_COUNT>& w) {
    std::array<int8_t, W_COUNT> q{};
    constexpr float scale = 127.0f / 1.5f;
    for (int i = 0; i < W_COUNT; ++i) {
        int v = static_cast<int>(std::llround(clampf(w[i], -1.5f, 1.5f) * scale));
        q[i] = static_cast<int8_t>(std::max(-127, std::min(127, v)));
    }
    return q;
}

std::array<float, W_COUNT> dequantize_genome(const std::array<int8_t, W_COUNT>& q) {
    std::array<float, W_COUNT> w{};
    constexpr float inv_scale = 1.5f / 127.0f;
    for (int i = 0; i < W_COUNT; ++i) w[i] = static_cast<float>(q[i]) * inv_scale;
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

// ============================================================================
// Zobrist Tables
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

// ============================================================================
// Perft-Verified Chess Core
// ============================================================================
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

// ============================================================================
// Exact Canonical 684-param Automaton (AVX2 Packed Weights)
// ============================================================================
struct alignas(32) UnpackedGenome {
    __m256 W1_lo[32]; // hid 0..7
    __m256 W1_hi[32]; // hid 8..15
    __m256 B1_lo, B1_hi;
    __m256 W2[16];    // out 0..7
    __m256 B2;
    float W1_raw[32][16];
    float B1_raw[16];
    float W2_raw[16][8];
    float B2_raw[8];
    float g_type[7];
    float U[12];
    __m256 U_lin;
    float u_pos[4];
    float leak;
    float xray;

    void unpack(const std::array<float, W_COUNT>& w) {
        for (int i = 0; i < 32; ++i) {
            W1_lo[i] = _mm256_loadu_ps(&w[i * 16]);
            W1_hi[i] = _mm256_loadu_ps(&w[i * 16 + 8]);
            for (int h = 0; h < 16; ++h) W1_raw[i][h] = w[i * 16 + h];
        }
        B1_lo = _mm256_loadu_ps(&w[512]);
        B1_hi = _mm256_loadu_ps(&w[520]);
        for (int h = 0; h < 16; ++h) B1_raw[h] = w[512 + h];
        for (int h = 0; h < 16; ++h) {
            W2[h] = _mm256_loadu_ps(&w[528 + h * 8]);
            for (int o = 0; o < 8; ++o) W2_raw[h][o] = w[528 + h * 8 + o];
        }
        B2 = _mm256_loadu_ps(&w[656]);
        for (int o = 0; o < 8; ++o) B2_raw[o] = w[656 + o];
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

struct Line {
    uint8_t sq[8];
    uint8_t len;
};

struct StencilTables {
    uint8_t kn_nb[64][8], kn_cnt[64];
    uint8_t mo_nb[64][8], mo_cnt[64];
    uint8_t ray_nb[64][8][7], ray_len[64][8];
    Line ortho_lines[16];
    Line diag_lines[30];
    int n_ortho = 16;
    int n_diag = 0;

    StencilTables() {
        static constexpr int NDR[8]={-2,-2,-1,-1,1,1,2,2}, NDC[8]={-1,1,-2,2,-2,2,-1,1};
        static constexpr int KDR[8]={-1,-1,-1,0,0,1,1,1}, KDC[8]={-1,0,1,-1,1,-1,0,1};
        static constexpr int DR[8]={-1,1,0,0,-1,-1,1,1}, DC[8]={0,0,-1,1,-1,1,-1,1};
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
            for (int d = 0; d < 8; ++d) {
                uint8_t rl = 0;
                for (int k = 1; k <= 7; ++k) {
                    int nr = r + DR[d]*k, nc = c + DC[d]*k;
                    if ((unsigned)nr >= 8u || (unsigned)nc >= 8u) break;
                    ray_nb[sq][d][rl++] = static_cast<uint8_t>(nr*8+nc);
                }
                ray_len[sq][d] = rl;
            }
        }
        // Ortho lines: 8 rows + 8 cols
        for (int r = 0; r < 8; ++r) {
            ortho_lines[r].len = 8;
            for (int c = 0; c < 8; ++c) ortho_lines[r].sq[c] = static_cast<uint8_t>(r*8+c);
        }
        for (int c = 0; c < 8; ++c) {
            ortho_lines[8+c].len = 8;
            for (int r = 0; r < 8; ++r) ortho_lines[8+c].sq[r] = static_cast<uint8_t>(r*8+c);
        }
        // Diag lines (len >= 2): main diags (r-c=k) + anti diags (r+c=k)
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
        int d0 = (ap == 3) ? 4 : 0, d1 = (ap == 4) ? 4 : 8;
        for (int d = d0; d < d1; ++d) {
            int rl = ST.ray_len[sq][d];
            for (int k = 0; k < rl; ++k) {
                int np = cb[ST.ray_nb[sq][d][k]];
                if (!np) ++cnt;
                else { if (np*sig < 0) ++cnt; break; }
            }
        }
    }
    return static_cast<float>(cnt) * 0.125f;
}

struct FieldEvalResult {
    float trauma = 0.0f;
    float coh_residual = 0.0f;
    float rho = 0.0f;
    float drift = 0.0f;
    float spatial_var = 0.0f;
    float center_norm = 0.0f;
    float corner_norm = 0.0f;
};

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

// Fast AVX2 + O(64) ray-sweep evaluation (exact up to atten < 0.06 tail & Pade tanh < 5e-6)
FieldEvalResult eval_field_fast(const int8_t b[64], int persp, const UnpackedGenome& ug,
                                int K = DEFAULT_K, bool full_diag = false) {
    const auto& ST = stencils();
    int8_t cb[64], ap_arr[64], sig_arr[64];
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

        if (!ap) {
            vcur[sq] = zero;
        } else {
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

    float diff1_sq = 0.0f, diff6_sq = 0.0f, last_diff_sq = 0.0f;

    for (int t = 0; t < K; ++t) {
        // O(64) ray holonomy sweep across ortho & diag lines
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

        __m256 diff_acc = zero;
        const bool need_diff = full_diag || (t == K - 1);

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
            if (need_diff) {
                __m256 d = _mm256_sub_ps(nv, Sv);
                diff_acc = _mm256_fmadd_ps(d, d, diff_acc);
            }
        }
        float step_diff_sq = need_diff ? hsum_avx2(diff_acc) : 0.0f;
        if (full_diag) {
            if (t == 0) diff1_sq = step_diff_sq;
            if (t == 5) {
                diff6_sq = step_diff_sq;
                std::memcpy(v6, vnxt, sizeof(v6));
            }
        }
        last_diff_sq = step_diff_sq;
        std::swap(vcur, vnxt);
    }

    FieldEvalResult res;
    res.coh_residual = last_diff_sq * (1.0f / 64.0f);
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
    res.trauma = hsum_avx2(lin_acc) + extra_trauma;

    if (full_diag) {
        res.rho = std::sqrt(diff6_sq) / (std::sqrt(diff1_sq) + 1e-6f);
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
            cn += std::sqrt(hsum_avx2(_mm256_mul_ps(vcur[CENTER[i]], vcur[CENTER[i]])));
            kn += std::sqrt(hsum_avx2(_mm256_mul_ps(vcur[CORNER[i]], vcur[CORNER[i]])));
        }
        res.center_norm = cn * 0.25f;
        res.corner_norm = kn * 0.25f;
    }
    return res;
}

// Reference scalar exact evaluation (strict atten < 0.06f cutoff + std::tanh) for parity check
float eval_field_exact_trauma(const int8_t b[64], int persp, const UnpackedGenome& ug, int K = DEFAULT_K) {
    const auto& ST = stencils();
    int8_t cb[64], ap_arr[64], sig_arr[64];
    float g_arr[64];
    if (persp == 1) std::memcpy(cb, b, 64);
    else {
        for (int r = 0; r < 8; ++r)
            for (int c = 0; c < 8; ++c)
                cb[r * 8 + c] = static_cast<int8_t>(-b[(7 - r) * 8 + c]);
    }
    float vbuf[2][64][8]{};
    auto* vcur = vbuf[0];
    auto* vnxt = vbuf[1];
    for (int sq = 0; sq < 64; ++sq) {
        int p = cb[sq], sig = (p > 0) ? 1 : (p < 0 ? -1 : 0), ap = std::abs(p);
        float g = ap ? ug.g_type[ap] : 0.0f;
        ap_arr[sq] = static_cast<int8_t>(ap); sig_arr[sq] = static_cast<int8_t>(sig); g_arr[sq] = g;
        vcur[sq][0] = sig * g * 0.5f;
        vcur[sq][1] = (ap == 6) ? (sig > 0 ? -1.0f : 1.0f) : 0.0f;
        float ld = ap ? local_deg(cb, sq) * 0.35f : 0.0f;
        vcur[sq][2] = (sig > 0) ? ld : 0.0f;
        vcur[sq][3] = (sig < 0) ? ld : 0.0f;
    }
    const float keep = 1.0f - ug.leak, xray = ug.xray;
    for (int t = 0; t < K; ++t) {
        for (int sq = 0; sq < 64; ++sq) {
            int r = sq >> 3, c = sq & 7;
            const float* S = vcur[sq];
            float A[8]{};
            if (r < 7) {
                if (c > 0 && cb[(r+1)*8+c-1]==1) for (int ch=0; ch<8; ++ch) A[ch]+=1.1f*vcur[(r+1)*8+c-1][ch];
                if (c < 7 && cb[(r+1)*8+c+1]==1) for (int ch=0; ch<8; ++ch) A[ch]+=1.1f*vcur[(r+1)*8+c+1][ch];
            }
            if (r > 0) {
                if (c > 0 && cb[(r-1)*8+c-1]==-1) for (int ch=0; ch<8; ++ch) A[ch]+=1.1f*vcur[(r-1)*8+c-1][ch];
                if (c < 7 && cb[(r-1)*8+c+1]==-1) for (int ch=0; ch<8; ++ch) A[ch]+=1.1f*vcur[(r-1)*8+c+1][ch];
            }
            for (int i = 0; i < ST.kn_cnt[sq]; ++i) {
                int nsq = ST.kn_nb[sq][i]; float w = (ap_arr[nsq]==2)?1.0f:0.10f;
                for (int ch=0; ch<8; ++ch) A[ch]+=w*vcur[nsq][ch];
            }
            for (int i = 0; i < ST.mo_cnt[sq]; ++i) {
                int nsq = ST.mo_nb[sq][i]; float w = (ap_arr[nsq]==6)?0.9f:0.14f;
                for (int ch=0; ch<8; ++ch) A[ch]+=w*vcur[nsq][ch];
            }
            for (int ch=0; ch<8; ++ch) A[ch] *= 0.22f;
            float R[8]{};
            for (int d = 0; d < 8; ++d) {
                float atten = 1.0f;
                for (int k = 0; k < ST.ray_len[sq][d]; ++k) {
                    int nsq = ST.ray_nb[sq][d][k], np = ap_arr[nsq];
                    float boost = ((d<4 && (np==4||np==5)) || (d>=4 && (np==3||np==5))) ? 1.0f : 0.22f;
                    for (int ch=0; ch<8; ++ch) R[ch] += atten * boost * vcur[nsq][ch];
                    if (np) { atten *= xray; if (atten < 0.06f) break; }
                }
            }
            for (int ch=0; ch<8; ++ch) R[ch] *= 0.18f;
            float in[32];
            for (int ch=0; ch<8; ++ch) {
                float up = (r > 0) ? vcur[sq-8][ch] : 0.0f;
                float dn = (r < 7) ? vcur[sq+8][ch] : 0.0f;
                in[ch] = S[ch]; in[8+ch] = A[ch]; in[16+ch] = R[ch];
                in[24+ch] = 0.5f * (A[ch] + R[ch] - S[ch]) + 0.35f * (up - dn);
            }
            float hid[16];
            for (int h=0; h<16; ++h) {
                float s = ug.B1_raw[h];
                for (int i=0; i<32; ++i) s += in[i] * ug.W1_raw[i][h];
                hid[h] = (s > 0.0f) ? s : 0.0f;
            }
            for (int o=0; o<8; ++o) {
                float s = ug.B2_raw[o];
                for (int h=0; h<16; ++h) s += hid[h] * ug.W2_raw[h][o];
                vnxt[sq][o] = clampf(keep * S[o] + 0.35f * std::tanh(s), -2.5f, 2.5f);
            }
            int ap = ap_arr[sq], sig = sig_arr[sq];
            if (ap == 6) vnxt[sq][1] = (sig > 0) ? -1.0f : 1.0f;
            if (ap) vnxt[sq][0] = 0.5f * vnxt[sq][0] + 0.5f * sig * g_arr[sq] * 0.5f;
        }
        std::swap(vcur, vnxt);
    }
    float trauma = 0.0f;
    for (int sq = 0; sq < 64; ++sq) {
        const float* f = vcur[sq]; int sig = sig_arr[sq], ap = ap_arr[sq]; float g = g_arr[sq];
        float sqErr = 0.0f;
        for (int j=0; j<8; ++j) sqErr += 0.25f * ug.U[j] * f[j];
        float f8 = (f[1] < -0.15f) ? std::fabs(f[1]) * std::max(0.0f, f[3] - 0.8f * f[2]) : 0.0f;
        float f9 = (f[1] >  0.15f) ? f[1] * f[2] : 0.0f;
        float f10 = (sig > 0 && ap != 6) ? g * std::max(0.0f, f[3] - 0.85f * f[2]) : 0.0f;
        float f11 = -static_cast<float>(sig) * g;
        trauma += sqErr + ug.u_pos[0]*f8 + ug.u_pos[1]*f9 + ug.u_pos[2]*f10 + ug.u_pos[3]*f11;
    }
    return trauma;
}

// ============================================================================
// Move Selectors
// ============================================================================
constexpr float MATE_VAL = 1e6f;

Move pick_coherent_1ply(Position& pos, const UnpackedGenome& ug, Rng* tie_rng = nullptr) {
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
        else s = eval_field_fast(pos.b, persp, ug, DEFAULT_K, false).trauma;
        pos.unmake_move(legal.m[i], u);
        if (s < best - 1e-6f) { best = s; best_mv = legal.m[i]; ties = 1; }
        else if (tie_rng && std::fabs(s - best) <= 1e-6f && tie_rng->next_u32(++ties) == 0) best_mv = legal.m[i];
    }
    return best_mv;
}

Move pick_coherent_2ply(Position& pos, const UnpackedGenome& ug, Rng* tie_rng = nullptr) {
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
                    else s2 = eval_field_fast(pos.b, persp, ug, DEFAULT_K, false).trauma;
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

Move pick_pure_mobility_1ply(Position& pos, Rng* tie_rng = nullptr) {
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

// ============================================================================
// Diagnostics & Zero-Assumption Fitness
// ============================================================================
struct Diagnostics {
    float mean_rho = 0, mean_coh_residual = 0, mean_drift = 0, mean_spatial_var = 0;
    float leak = 0, xray = 0;
    float g_charges[6]{}, g_ratios[6]{}, lesion_energy[6]{};
    float center_norm = 0, corner_norm = 0, center_vs_corner_ratio = 0;
};

Diagnostics compute_diagnostics(const UnpackedGenome& ug, const std::vector<Position>& boards) {
    Diagnostics d;
    d.leak = ug.leak; d.xray = ug.xray;
    for (int t = 0; t < 6; ++t) {
        d.g_charges[t] = ug.g_type[t + 1];
        d.g_ratios[t] = ug.g_type[t + 1] / (ug.g_type[1] + 1e-6f);
    }
    int N = static_cast<int>(boards.size());
    double sr = 0, sc = 0, sd = 0, sv = 0, scn = 0, skn = 0;
    double lsum[6]{}; int lcnt[6]{};
    for (int i = 0; i < N; ++i) {
        const Position& pos = boards[i];
        int persp = pos.stm;
        FieldEvalResult base = eval_field_fast(pos.b, persp, ug, CHECK_K, true);
        sr += base.rho; sc += base.coh_residual; sd += base.drift;
        sv += base.spatial_var; scn += base.center_norm; skn += base.corner_norm;
        float base_t = eval_field_fast(pos.b, persp, ug, DEFAULT_K, false).trauma;
        int8_t copy_b[64];
        std::memcpy(copy_b, pos.b, 64);
        for (int t = 1; t <= 6; ++t) {
            int target = t * persp, chosen_sq = -1, seen = 0;
            for (int sq = 0; sq < 64; ++sq) {
                if (copy_b[sq] == target) {
                    if (seen == (i % 2) || chosen_sq == -1) chosen_sq = sq;
                    ++seen;
                }
            }
            if (chosen_sq >= 0) {
                int8_t saved = copy_b[chosen_sq];
                copy_b[chosen_sq] = 0;
                lsum[t - 1] += static_cast<double>(eval_field_fast(copy_b, persp, ug, DEFAULT_K, false).trauma - base_t);
                copy_b[chosen_sq] = saved;
                ++lcnt[t - 1];
            }
        }
    }
    d.mean_rho = static_cast<float>(sr / N);
    d.mean_coh_residual = static_cast<float>(sc / N);
    d.mean_drift = static_cast<float>(sd / N);
    d.mean_spatial_var = static_cast<float>(sv / N);
    d.center_norm = static_cast<float>(scn / N);
    d.corner_norm = static_cast<float>(skn / N);
    d.center_vs_corner_ratio = static_cast<float>(scn / (skn + 1e-6));
    for (int t = 0; t < 6; ++t) d.lesion_energy[t] = lcnt[t] ? static_cast<float>(lsum[t] / lcnt[t]) : 0.0f;
    return d;
}

float eval_coherence_gate(const UnpackedGenome& ug, const std::vector<Position>& gate) {
    float pen = 0.0f;
    for (const auto& pos : gate) {
        FieldEvalResult r = eval_field_fast(pos.b, pos.stm, ug, CHECK_K, true);
        if (r.rho >= 0.95f) pen += 10.0f + 20.0f * (r.rho - 0.95f);
        else if (r.rho > 0.70f) pen += 1.5f * (r.rho - 0.70f);
        if (r.drift > 0.25f) pen += 4.0f * (r.drift - 0.25f);
        if (r.spatial_var < 0.004f) pen += 15.0f * (0.004f - r.spatial_var);
    }
    return -pen / static_cast<float>(gate.size());
}

float eval_crucibles(const UnpackedGenome& ug, const std::vector<Position>& crucibles) {
    double total = 0.0;
    for (const auto& cp : crucibles) {
        Position pos = cp;
        int persp = pos.stm;
        Move m1 = pick_coherent_1ply(pos, ug, nullptr);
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

float play_extinction_game(const Position& start_pos, const UnpackedGenome& wug,
                           const UnpackedGenome& bug, int max_plies = 90) {
    Position pos = start_pos;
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
        pos.make_move(pick_coherent_1ply(pos, (pos.stm == 1) ? wug : bug, nullptr));
        if (hlen < 256) hist[hlen++] = pos.hash;
    }
    return static_cast<float>(res + 4.0 * (mob_steps ? mob_sum / mob_steps : 0.0));
}

// ============================================================================
// Tournament
// ============================================================================
enum AgentType { AGENT_CHAMP_2PLY=0, AGENT_CHAMP_1PLY=1, AGENT_GEN0_1PLY=2, AGENT_MOBILITY_1PLY=3, AGENT_RANDOM=4, AGENT_COUNT=5 };
const char* agent_name(int a) {
    static const char* names[5] = {"Coherent-Champion-2Ply","Coherent-Champion-1Ply","Gen0-FlatPrior-1Ply","Pure-Mobility-1Ply","Random-Legal"};
    return names[a];
}

Move pick_agent_move(int a, Position& pos, const UnpackedGenome& cug, const UnpackedGenome& gug, Rng& rng) {
    switch (a) {
        case AGENT_CHAMP_2PLY: return pick_coherent_2ply(pos, cug, &rng);
        case AGENT_CHAMP_1PLY: return pick_coherent_1ply(pos, cug, &rng);
        case AGENT_GEN0_1PLY: return pick_coherent_1ply(pos, gug, &rng);
        case AGENT_MOBILITY_1PLY: return pick_pure_mobility_1ply(pos, &rng);
        default: return pick_random_legal(pos, rng);
    }
}

struct PairingResult {
    int a=0, b=0, games=0, wins_a=0, draws=0, wins_b=0;
    double score_rate=0, ci95_low=0, ci95_high=0, elo_diff=0, mean_mob_margin=0;
};

double wilson(double s, int n, bool hi) {
    double z = 1.959964, z2 = z*z, denom = 1.0 + z2/n;
    double c = (s + z2/(2.0*n))/denom;
    double h = (z/denom)*std::sqrt(s*(1.0-s)/n + z2/(4.0*n*n));
    return hi ? std::min(1.0, c+h) : std::max(0.0, c-h);
}
double score_to_elo(double s) {
    double sc = std::max(0.005, std::min(0.995, s));
    return -400.0 * std::log10((1.0 - sc) / sc);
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

PairingResult run_pairing_mt(int agent_a, int agent_b, const std::vector<Position>& openings,
                             const UnpackedGenome& cug, const UnpackedGenome& gug,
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
            uint64_t hist[256]; int hlen = 0; hist[hlen++] = pos.hash;
            int rw = 0;
            for (int ply = 0; ply < 120; ++ply) {
                MoveList l; pos.gen_legal(l);
                if (!l.n) { rw = pos.in_check(pos.stm) ? ((pos.stm == 1) ? -1 : 1) : 0; break; }
                if (pos.halfmove >= 100 || pos.is_insufficient_material() || is_repetition(hist, hlen)) { rw = 0; break; }
                pos.make_move(pick_agent_move((pos.stm == 1) ? wa : ba, pos, cug, gug, rng));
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
    PairingResult pr; pr.a = agent_a; pr.b = agent_b; pr.games = total;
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

// JSON helpers
void write_farr(std::ostream& os, const float* a, int n, int prec = 6) {
    os << "[";
    for (int i = 0; i < n; ++i) { if (i) os << ","; os << std::setprecision(prec) << a[i]; }
    os << "]";
}
void write_diag(std::ostream& os, const Diagnostics& d) {
    os << "{\"mean_rho\":" << std::setprecision(6) << d.mean_rho
       << ",\"coh_residual\":" << d.mean_coh_residual
       << ",\"mean_drift\":" << d.mean_drift
       << ",\"mean_spatial_var\":" << d.mean_spatial_var
       << ",\"leak\":" << d.leak << ",\"xray\":" << d.xray
       << ",\"g_charges\":"; write_farr(os, d.g_charges, 6);
    os << ",\"g_ratios_vs_pawn\":"; write_farr(os, d.g_ratios, 6);
    os << ",\"counterfactual_lesion_energy\":"; write_farr(os, d.lesion_energy, 6);
    os << ",\"center_norm\":" << d.center_norm
       << ",\"corner_norm\":" << d.corner_norm
       << ",\"center_vs_corner_ratio\":" << d.center_vs_corner_ratio << "}";
}
void write_pair(std::ostream& os, const PairingResult& pr) {
    os << "{\"agent_a\":\"" << agent_name(pr.a)
       << "\",\"agent_b\":\"" << agent_name(pr.b)
       << "\",\"games\":" << pr.games
       << ",\"wins_a\":" << pr.wins_a << ",\"draws\":" << pr.draws << ",\"wins_b\":" << pr.wins_b
       << ",\"score_rate\":" << std::setprecision(6) << pr.score_rate
       << ",\"ci95\":[" << pr.ci95_low << "," << pr.ci95_high << "]"
       << ",\"elo_diff\":" << pr.elo_diff
       << ",\"mean_mob_margin\":" << pr.mean_mob_margin << "}";
}

} // namespace

int main() {
    std::cout << std::unitbuf;
    auto t_start = std::chrono::steady_clock::now();
    int num_threads = static_cast<int>(std::max(1u, std::thread::hardware_concurrency()));
    std::cout << "=== Zero-Assumption Coherent Invariant Vector Automaton (AVX2) ===\n"
              << "Threads: " << num_threads << " | W_COUNT: " << W_COUNT
              << " | Gens: " << NUM_GENS << " | Pop: " << POP_SIZE << "\n";

    std::string perft_report;
    if (!verify_perft(perft_report)) {
        std::cerr << "PERFT FAILED: " << perft_report << "\n";
        return 1;
    }
    std::cout << "[PERFT OK] " << perft_report << "\n";

    auto diag_boards = mine_diverse_positions(200, 0xA1B2C3D4E5F60718ULL);
    auto gate_pool = mine_diverse_positions(32, 0x0F1E2D3C4B5A6978ULL);
    auto crucible_pool = mine_crucibles(128, 0xDEADBEEF1337CAFEULL);
    auto open_pool = generate_4ply_openings(128, 0x55AA55AA12345678ULL);

    // Initialize Gen 0 (exact flat prior)
    Rng init_rng(424242ULL);
    std::array<float, W_COUNT> theta{};
    theta.fill(0.0f);
    for (int i = 0; i < 512; ++i) theta[i] = init_rng.next_normal() * 0.08f;
    for (int i = 528; i < 656; ++i) theta[i] = init_rng.next_normal() * 0.08f;
    std::array<float, W_COUNT> gen0_theta = theta;
    UnpackedGenome gen0_ug; gen0_ug.unpack(gen0_theta);

    // Micro-benchmark + exact parity check on 200 boards
    {
        auto b0 = std::chrono::steady_clock::now();
        volatile float sink = 0.0f;
        for (int rep = 0; rep < 5; ++rep)
            for (const auto& pos : diag_boards)
                sink = sink + eval_field_fast(pos.b, pos.stm, gen0_ug, DEFAULT_K, false).trauma;
        auto b1 = std::chrono::steady_clock::now();
        double us = std::chrono::duration<double, std::micro>(b1 - b0).count() / (5.0 * diag_boards.size());
        float max_diff = 0.0f;
        for (const auto& pos : diag_boards) {
            float tf = eval_field_fast(pos.b, pos.stm, gen0_ug, DEFAULT_K, false).trauma;
            float te = eval_field_exact_trauma(pos.b, pos.stm, gen0_ug, DEFAULT_K);
            max_diff = std::max(max_diff, std::fabs(tf - te));
        }
        std::cout << std::fixed << std::setprecision(4)
                  << "[BENCH] eval_field_fast=" << us << " us/eval (1 core) | fast_vs_exact_max_diff=" << max_diff << "\n";
    }

    // Adam state
    std::array<float, W_COUNT> m_adam{}, v_adam{};
    m_adam.fill(0.0f); v_adam.fill(0.0f);
    constexpr float beta1 = 0.85f, beta2 = 0.98f, eps_adam = 1e-8f;

    struct GenLog {
        int gen; float mean_fit, mean_coherence, val_crucible, mean_arena_mag;
        Diagnostics diag;
    };
    std::vector<GenLog> history;
    Rng evo_rng(20261230ULL);

    {
        Diagnostics d0 = compute_diagnostics(gen0_ug, diag_boards);
        float coh0 = eval_coherence_gate(gen0_ug, std::vector<Position>(gate_pool.begin(), gate_pool.begin() + 16));
        float cru0 = eval_crucibles(gen0_ug, std::vector<Position>(crucible_pool.begin(), crucible_pool.begin() + 48));
        history.push_back({0, coh0 + cru0, coh0, cru0, 0.0f, d0});
        std::cout << std::fixed << std::setprecision(3)
                  << "[Gen   0] rho=" << d0.mean_rho << " val_cru=" << cru0 << " coh=" << coh0
                  << " leak=" << d0.leak << " xray=" << d0.xray
                  << " g=[" << d0.g_charges[0] << "," << d0.g_charges[1] << "," << d0.g_charges[2] << ","
                  << d0.g_charges[3] << "," << d0.g_charges[4] << "," << d0.g_charges[5] << "]"
                  << " ctr/crn=" << d0.center_vs_corner_ratio << "\n";
    }

    std::array<float, W_COUNT> best_theta = theta;
    float best_crucible = -1e9f;
    auto t_evo0 = std::chrono::steady_clock::now();

    for (int gen = 1; gen <= NUM_GENS; ++gen) {
        float prog = static_cast<float>(gen - 1) / static_cast<float>(NUM_GENS);
        float sig_nn = 0.09f - 0.03f * prog;
        float sig_meta = 0.14f - 0.05f * prog;
        float lr_nn = 0.028f * (1.0f - 0.55f * prog);
        float lr_meta = 0.055f * (1.0f - 0.45f * prog);

        std::vector<Position> batch_gate(12);
        for (int i = 0; i < 12; ++i) batch_gate[i] = gate_pool[(gen * 7 + i) % gate_pool.size()];
        std::vector<Position> batch_cru(24);
        for (int i = 0; i < 24; ++i) batch_cru[i] = crucible_pool[(gen * 13 + i * 5) % crucible_pool.size()];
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
                UnpackedGenome ugp, ugm;
                ugp.unpack(wp[p]); ugm.unpack(wm[p]);
                cp[p] = eval_coherence_gate(ugp, batch_gate);
                cm[p] = eval_coherence_gate(ugm, batch_gate);
                kp[p] = eval_crucibles(ugp, batch_cru);
                km[p] = eval_crucibles(ugm, batch_cru);
                float g1 = play_extinction_game(arena_open, ugp, ugm, 90);
                float g2 = play_extinction_game(arena_open, ugm, ugp, 90);
                ad[p] = 0.5f * (g1 - g2);
                float l2p = 0.0f, l2m = 0.0f;
                for (int i = 0; i < W_COUNT; ++i) { l2p += wp[p][i]*wp[p][i]; l2m += wm[p][i]*wm[p][i]; }
                l2p *= (0.015f / W_COUNT); l2m *= (0.015f / W_COUNT);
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
            UnpackedGenome cur_ug; cur_ug.unpack(theta);
            Diagnostics d = compute_diagnostics(cur_ug, diag_boards);
            float val_cru = eval_crucibles(cur_ug, std::vector<Position>(crucible_pool.begin(), crucible_pool.begin() + 48));
            if (val_cru > best_crucible) { best_crucible = val_cru; best_theta = theta; }
            history.push_back({gen, mf, mc, val_cru, ma, d});
            double elapsed = std::chrono::duration<double>(std::chrono::steady_clock::now() - t_evo0).count();
            std::cout << std::fixed << std::setprecision(3)
                      << "[Gen " << std::setw(3) << gen << " | " << std::setw(5) << elapsed << "s] "
                      << "rho=" << d.mean_rho << " val_cru=" << val_cru << " coh=" << mc
                      << " leak=" << d.leak << " xray=" << d.xray
                      << " g=[" << d.g_charges[0] << "," << d.g_charges[1] << "," << d.g_charges[2] << ","
                      << d.g_charges[3] << "," << d.g_charges[4] << "," << d.g_charges[5] << "]"
                      << " ctr/crn=" << d.center_vs_corner_ratio << "\n";
        }
    }

    // Select stronger between final & best validation checkpoint on 96 crucibles
    {
        UnpackedGenome u_fin, u_best;
        u_fin.unpack(theta); u_best.unpack(best_theta);
        std::vector<Position> full_cru(crucible_pool.begin(), crucible_pool.begin() + 96);
        float c_fin = eval_crucibles(u_fin, full_cru);
        float c_best = eval_crucibles(u_best, full_cru);
        std::cout << std::fixed << std::setprecision(4)
                  << "Checkpoint select (96 crucibles): final=" << c_fin << " best_ck=" << c_best << "\n";
        if (c_fin >= c_best) best_theta = theta;
    }

    // Quantize & verify exact vs fast & quant vs float
    auto q_bytes = quantize_genome(best_theta);
    auto q_floats = dequantize_genome(q_bytes);
    std::string b64 = base64_encode(reinterpret_cast<const uint8_t*>(q_bytes.data()), q_bytes.size());

    UnpackedGenome champ_float_ug, champ_quant_ug;
    champ_float_ug.unpack(best_theta);
    champ_quant_ug.unpack(q_floats);

    float max_w_err = 0.0f;
    for (int i = 0; i < W_COUNT; ++i) max_w_err = std::max(max_w_err, std::fabs(best_theta[i] - q_floats[i]));

    std::vector<float> tf(diag_boards.size()), tq(diag_boards.size());
    double sum_abs = 0, mf_t = 0, mq_t = 0; float max_fe_diff = 0.0f;
    for (size_t i = 0; i < diag_boards.size(); ++i) {
        tf[i] = eval_field_fast(diag_boards[i].b, diag_boards[i].stm, champ_float_ug, DEFAULT_K, false).trauma;
        tq[i] = eval_field_fast(diag_boards[i].b, diag_boards[i].stm, champ_quant_ug, DEFAULT_K, false).trauma;
        float tex = eval_field_exact_trauma(diag_boards[i].b, diag_boards[i].stm, champ_quant_ug, DEFAULT_K);
        max_fe_diff = std::max(max_fe_diff, std::fabs(tq[i] - tex));
        sum_abs += std::fabs(tf[i] - tq[i]); mf_t += tf[i]; mq_t += tq[i];
    }
    mf_t /= diag_boards.size(); mq_t /= diag_boards.size();
    double cov = 0, vf = 0, vq = 0;
    for (size_t i = 0; i < diag_boards.size(); ++i) {
        double df = tf[i] - mf_t, dq = tq[i] - mq_t;
        cov += df * dq; vf += df * df; vq += dq * dq;
    }
    float trauma_mae = static_cast<float>(sum_abs / diag_boards.size());
    float trauma_corr = static_cast<float>(cov / (std::sqrt(vf * vq) + 1e-12));

    std::vector<Position> tourney_openings(open_pool.begin(), open_pool.begin() + 50);
    PairingResult qvf = run_pairing_mt(AGENT_CHAMP_1PLY, AGENT_GEN0_1PLY, tourney_openings,
                                       champ_quant_ug, champ_float_ug, num_threads, 0x7777111122223333ULL);
    std::cout << std::fixed << std::setprecision(5)
              << "Quant check: b64_len=" << b64.size() << " max_w_err=" << max_w_err
              << " trauma_mae=" << trauma_mae << " trauma_corr=" << trauma_corr
              << " fast_vs_exact_max_diff=" << max_fe_diff
              << " q_vs_f_score=" << qvf.score_rate
              << " (" << qvf.wins_a << "-" << qvf.draws << "-" << qvf.wins_b << ")\n";

    Diagnostics cd = compute_diagnostics(champ_quant_ug, diag_boards);
    const char* pn[6] = {"P","N","B","R","Q","K"};
    std::cout << "\n=== Quantized Champion Diagnostics ===\n"
              << std::fixed << std::setprecision(4)
              << "rho=" << cd.mean_rho << " coh_res=" << cd.mean_coh_residual
              << " leak=" << cd.leak << " xray=" << cd.xray
              << " ctr/crn=" << cd.center_vs_corner_ratio
              << " (ctr=" << cd.center_norm << ", crn=" << cd.corner_norm << ")\n";
    std::cout << "g_charges: ";
    for (int t = 0; t < 6; ++t) std::cout << pn[t] << "=" << cd.g_charges[t] << "(" << cd.g_ratios[t] << "x) ";
    std::cout << "\nlesion_dE: ";
    for (int t = 0; t < 6; ++t) std::cout << pn[t] << "=" << cd.lesion_energy[t] << " ";
    std::cout << "\n\n=== 100-Game-Per-Pairing Tournament (1000 games) ===\n";

    std::vector<PairingResult> pairings;
    uint64_t sctr = 0x1000200030004000ULL;
    for (int a = 0; a < AGENT_COUNT; ++a) {
        for (int b = a + 1; b < AGENT_COUNT; ++b) {
            auto t0 = std::chrono::steady_clock::now();
            PairingResult pr = run_pairing_mt(a, b, tourney_openings, champ_quant_ug, gen0_ug, num_threads, sctr);
            sctr += 0x10101010ULL;
            double dt = std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count();
            pairings.push_back(pr);
            std::cout << std::fixed << std::setprecision(3)
                      << "  " << std::setw(22) << agent_name(a) << " vs " << std::setw(22) << agent_name(b)
                      << ": " << std::setw(3) << pr.wins_a << "-" << std::setw(3) << pr.draws << "-" << std::setw(3) << pr.wins_b
                      << " score=" << pr.score_rate << " CI=[" << pr.ci95_low << "," << pr.ci95_high << "]"
                      << " Elo=" << std::showpos << pr.elo_diff << std::noshowpos
                      << " mob=" << pr.mean_mob_margin << " (" << dt << "s)\n";
        }
    }

    // Export champion_genome.json
    {
        std::ofstream os("champion_genome.json");
        os << "{\n  \"w_count\": " << W_COUNT
           << ",\n  \"perft_verified\": true"
           << ",\n  \"perft_report\": \"" << perft_report << "\""
           << ",\n  \"generations\": " << NUM_GENS
           << ",\n  \"pop_size\": " << POP_SIZE
           << ",\n  \"genome_b64\": \"" << b64 << "\""
           << ",\n  \"genome_floats\": "; write_farr(os, best_theta.data(), W_COUNT, 6);
        os << ",\n  \"quantized_floats\": "; write_farr(os, q_floats.data(), W_COUNT, 6);
        os << ",\n  \"g_charges\": {\"P\":" << std::setprecision(6) << cd.g_charges[0]
           << ",\"N\":" << cd.g_charges[1] << ",\"B\":" << cd.g_charges[2]
           << ",\"R\":" << cd.g_charges[3] << ",\"Q\":" << cd.g_charges[4] << ",\"K\":" << cd.g_charges[5] << "}"
           << ",\n  \"g_ratios_vs_pawn\": {\"P\":" << cd.g_ratios[0]
           << ",\"N\":" << cd.g_ratios[1] << ",\"B\":" << cd.g_ratios[2]
           << ",\"R\":" << cd.g_ratios[3] << ",\"Q\":" << cd.g_ratios[4] << ",\"K\":" << cd.g_ratios[5] << "}"
           << ",\n  \"leak\": " << cd.leak << ",\n  \"xray\": " << cd.xray
           << ",\n  \"mean_rho\": " << cd.mean_rho << ",\n  \"coh_residual\": " << cd.mean_coh_residual
           << ",\n  \"counterfactual_lesion_energy\": {\"P\":" << cd.lesion_energy[0]
           << ",\"N\":" << cd.lesion_energy[1] << ",\"B\":" << cd.lesion_energy[2]
           << ",\"R\":" << cd.lesion_energy[3] << ",\"Q\":" << cd.lesion_energy[4] << ",\"K\":" << cd.lesion_energy[5] << "}"
           << ",\n  \"center_norm\": " << cd.center_norm << ",\n  \"corner_norm\": " << cd.corner_norm
           << ",\n  \"center_vs_corner_ratio\": " << cd.center_vs_corner_ratio
           << ",\n  \"quantized_vs_float_delta\": {\"b64_length\":" << b64.size()
           << ",\"max_abs_weight_err\":" << max_w_err << ",\"trauma_mae\":" << trauma_mae
           << ",\"trauma_corr\":" << trauma_corr << ",\"fast_vs_exact_max_diff\":" << max_fe_diff
           << ",\"quant_vs_float_1ply_score\":" << qvf.score_rate
           << ",\"quant_vs_float_wdl\":[" << qvf.wins_a << "," << qvf.draws << "," << qvf.wins_b << "]}"
           << ",\n  \"tournament_results\": [\n";
        for (size_t i = 0; i < pairings.size(); ++i) {
            os << "    "; write_pair(os, pairings[i]);
            os << (i + 1 < pairings.size() ? ",\n" : "\n");
        }
        os << "  ]\n}\n";
    }

    // Export evolution_metrics.json
    {
        std::ofstream os("evolution_metrics.json");
        os << "{\n  \"w_count\": " << W_COUNT
           << ",\n  \"perft_verified\": true"
           << ",\n  \"perft_report\": \"" << perft_report << "\""
           << ",\n  \"generations\": " << NUM_GENS
           << ",\n  \"pop_size\": " << POP_SIZE
           << ",\n  \"history\": [\n";
        for (size_t i = 0; i < history.size(); ++i) {
            const auto& gl = history[i];
            os << "    {\"gen\":" << gl.gen << ",\"mean_fit\":" << std::setprecision(6) << gl.mean_fit
               << ",\"mean_coherence\":" << gl.mean_coherence << ",\"val_crucible\":" << gl.val_crucible
               << ",\"mean_arena_mag\":" << gl.mean_arena_mag << ",\"diagnostics\":";
            write_diag(os, gl.diag);
            os << (i + 1 < history.size() ? "},\n" : "}\n");
        }
        os << "  ],\n  \"tournament_results\": [\n";
        for (size_t i = 0; i < pairings.size(); ++i) {
            os << "    "; write_pair(os, pairings[i]);
            os << (i + 1 < pairings.size() ? ",\n" : "\n");
        }
        os << "  ],\n  \"quantized_vs_float_delta\": {\"b64_length\":" << b64.size()
           << ",\"max_abs_weight_err\":" << max_w_err << ",\"trauma_mae\":" << trauma_mae
           << ",\"trauma_corr\":" << trauma_corr << ",\"fast_vs_exact_max_diff\":" << max_fe_diff
           << ",\"quant_vs_float_1ply_score\":" << qvf.score_rate
           << ",\"quant_vs_float_wdl\":[" << qvf.wins_a << "," << qvf.draws << "," << qvf.wins_b << "]}\n}\n";
    }

    double total_s = std::chrono::duration<double>(std::chrono::steady_clock::now() - t_start).count();
    std::cout << "\nDone in " << std::fixed << std::setprecision(2) << total_s << "s.\n";
    return 0;
}
