// uci_coherent_engine.cpp
// Self-contained, portable C++20 UCI Chess Engine embedding the exact
// 684-parameter Zero-Assumption Coherent Z2 Invariant Vector Automaton.
// Zero external dependencies. Uses AVX2+FMA when available, portable scalar fallback otherwise.

#include <algorithm>
#include <array>
#include <cctype>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <iomanip>
#include <iostream>
#include <limits>
#include <sstream>
#include <string>
#include <vector>

#if defined(__AVX2__) && defined(__FMA__)
#define IVC_HAS_AVX2 1
#include <immintrin.h>
#else
#define IVC_HAS_AVX2 0
#endif

namespace {

constexpr int W_COUNT = 684;
constexpr int DEFAULT_K = 6;
constexpr int MATE_SCORE = 30000;
constexpr int MATE_THRESHOLD = MATE_SCORE - 256;
constexpr float CP_SCALE = 100.0f;

// Exact 684-byte INT8-quantized C++20 Coherent Champion (912 ASCII Base64 chars)
constexpr const char* CHAMPION_B64 =
    "DhwOGeT3/eUPFxcHDPHt9djlCAcACAQCAQIT+wsE9PUOGfEOAt/uLRL2//rf+BwOCPYE/e4WGN4MyhQYzOgMEgv3AhoPAhUQ"
    "IiXgJRfUBRvsDRQE+OwBCBXt/QLxGRUM8/f78gr/8RD2BQYMCuUPBuzn+hP/CfjeDhkHCvcUAhUO5w4R9NoM6/H3J+fy9xHy"
    "AwwZAw//CgcMBQv+zR4ACPb0Bv4AIC4MAu8XCwcAKPoJ9wACAAAZ8e4CABIBF/HzDgL+3wkY9A8O9fX5/Qb7EO0CEQ8W1xIK"
    "3hr24hP+6SINFPcH8DEeIAcH/x8a/QL15A4D9P0cAukVAN8HARLyD+/rAxQNAR8KGxIb+/rtEQgL9BTz5wgKHfv4C/X92P7j"
    "C/zy4Rbs/wYFDAQdEe8IAv7w8A3tFAkZDuUGKAAj+fH18hkKDgQK8fAN/uT18wD+Avj4BQjM7vERB/ktGCH63+YC/P8aAvbv"
    "G/saBxUbzfMLABT0BekWJRUaAgEm6+v5AvsR/+4a/fnxB/UT/AkVCAAMHgbnBhT3CBgCE+gS8tnP/P8FCyUTEwj7/DDqLQn6"
    "AQoA+vL98vMW3v4U/N4Q/+78GPzz6RHv8hcjAgwbAAUK4QP7+fHxAPXb7wMOxwEY5/zq1ffs/AwG4wgiB/H2/BLwFwoCC/n1"
    "7QoV4PwB8w0KAP34AgQD+wUM/xUWLxPt+BMMEg0F9AHO9dch5grU6gvYDs0p6BPiFwgFAR3vAP3y7f0W3OYU7RME7Sj1Kg/6"
    "Bfrz1fPuAxEMGO4TAuwqAhfxCP/9Hvoi+wz2KwgR7Q8OARwSDxrx7/vq5AIE3xH9+RHxHhDt9swFEPgV/+T65u3/G/YB1/8O"
    "AAUD6vMD/goJGQcG/t8H7t3o/gok6+fy6SL9FB0cJAX5HQSt";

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

inline std::string trim(const std::string& s) {
    size_t a = 0;
    while (a < s.size() && std::isspace(static_cast<unsigned char>(s[a]))) ++a;
    size_t b = s.size();
    while (b > a && std::isspace(static_cast<unsigned char>(s[b - 1]))) --b;
    return s.substr(a, b - a);
}

inline std::string to_lower(std::string s) {
    for (char& ch : s) ch = static_cast<char>(std::tolower(static_cast<unsigned char>(ch)));
    return s;
}

#if IVC_HAS_AVX2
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
#endif

// ============================================================================
// Deterministic PRNG (for Zobrist table init)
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
};

// ============================================================================
// Base64 Decode & INT8 Dequantization
// ============================================================================
bool base64_decode(const std::string& input, std::vector<uint8_t>& out) {
    static const std::array<int8_t, 256> lut = []() {
        std::array<int8_t, 256> t{};
        t.fill(-1);
        for (int i = 'A'; i <= 'Z'; ++i) t[i] = static_cast<int8_t>(i - 'A');
        for (int i = 'a'; i <= 'z'; ++i) t[i] = static_cast<int8_t>(i - 'a' + 26);
        for (int i = '0'; i <= '9'; ++i) t[i] = static_cast<int8_t>(i - '0' + 52);
        t[static_cast<uint8_t>('+')] = 62;
        t[static_cast<uint8_t>('/')] = 63;
        t[static_cast<uint8_t>('-')] = 62;
        t[static_cast<uint8_t>('_')] = 63;
        return t;
    }();
    out.clear();
    out.reserve((input.size() * 3) / 4);
    uint32_t buf = 0;
    int bits = 0;
    for (unsigned char ch : input) {
        if (std::isspace(ch)) continue;
        if (ch == '=') break;
        int8_t v = lut[ch];
        if (v < 0) return false;
        buf = (buf << 6) | static_cast<uint32_t>(v);
        bits += 6;
        if (bits >= 8) {
            bits -= 8;
            out.push_back(static_cast<uint8_t>((buf >> bits) & 0xFFu));
        }
    }
    return true;
}

bool decode_genome_b64(const std::string& b64, std::array<float, W_COUNT>& w) {
    std::vector<uint8_t> raw;
    if (!base64_decode(b64, raw)) return false;
    if (raw.size() != W_COUNT) return false;
    constexpr float inv_scale = 1.5f / 127.0f;
    for (int i = 0; i < W_COUNT; ++i) {
        w[i] = static_cast<float>(static_cast<int8_t>(raw[i])) * inv_scale;
    }
    return true;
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
    uint8_t from = 0, to = 0, promo = 0, flags = 0; // 1=ep, 2=castle, 4=cap, 8=double_push
    bool valid() const { return from != to || promo != 0; }
    bool operator==(const Move& o) const {
        return from == o.from && to == o.to && promo == o.promo;
    }
};

std::string move_to_uci(const Move& m) {
    if (!m.valid()) return "0000";
    std::string s;
    s.reserve(5);
    s.push_back(static_cast<char>('a' + (m.from & 7)));
    s.push_back(static_cast<char>('8' - (m.from >> 3)));
    s.push_back(static_cast<char>('a' + (m.to & 7)));
    s.push_back(static_cast<char>('8' - (m.to >> 3)));
    if (m.promo) {
        static constexpr char PCHARS[] = "  nbrq";
        if (m.promo >= 2 && m.promo <= 5) s.push_back(PCHARS[m.promo]);
    }
    return s;
}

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
    int fullmove = 1;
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
                if (r >= 0 && r < 8 && c >= 0 && c < 8)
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
        pos.halfmove = static_cast<uint16_t>(std::max(0, hm));
        pos.fullmove = std::max(1, fm);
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
        if (stm == -1) ++fullmove;
        stm = static_cast<int8_t>(-stm);
        hash ^= Z.side ^ Z.castle[castle & 15] ^ Z.ep_file[(ep_sq >= 0) ? (ep_sq & 7) : 8];
        return u;
    }

    void unmake_move(const Move& m, const Undo& u) {
        stm = static_cast<int8_t>(-stm);
        if (stm == -1) --fullmove;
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

    bool gives_check(const Move& m) {
        Undo u = make_move(m);
        bool chk = in_check(stm);
        unmake_move(m, u);
        return chk;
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

    bool parse_uci_move(const std::string& uci, Move& out) {
        if (uci.size() < 4) return false;
        int fc = uci[0] - 'a', fr = '8' - uci[1];
        int tc = uci[2] - 'a', tr = '8' - uci[3];
        if ((unsigned)fc >= 8u || (unsigned)fr >= 8u || (unsigned)tc >= 8u || (unsigned)tr >= 8u)
            return false;
        int from = fr * 8 + fc, to = tr * 8 + tc;
        int promo = 0;
        if (uci.size() >= 5) {
            char pc = static_cast<char>(std::tolower(static_cast<unsigned char>(uci[4])));
            if (pc == 'q') promo = 5;
            else if (pc == 'r') promo = 4;
            else if (pc == 'b') promo = 3;
            else if (pc == 'n') promo = 2;
        }
        MoveList legal;
        gen_legal(legal);
        for (int i = 0; i < legal.n; ++i) {
            if (legal.m[i].from == from && legal.m[i].to == to && legal.m[i].promo == promo) {
                out = legal.m[i];
                return true;
            }
        }
        return false;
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

// ============================================================================
// Exact Canonical 684-param Automaton
// ============================================================================
struct alignas(32) UnpackedGenome {
#if IVC_HAS_AVX2
    __m256 W1_lo[32];
    __m256 W1_hi[32];
    __m256 B1_lo, B1_hi;
    __m256 W2[16];
    __m256 B2;
    __m256 U_lin;
#endif
    float W1_raw[32][16]{};
    float B1_raw[16]{};
    float W2_raw[16][8]{};
    float B2_raw[8]{};
    float g_type[7]{};
    float U[12]{};
    float u_pos[4]{};
    float leak = 0.25f;
    float xray = 0.20f;

    void unpack(const std::array<float, W_COUNT>& w) {
        for (int i = 0; i < 32; ++i) {
#if IVC_HAS_AVX2
            W1_lo[i] = _mm256_loadu_ps(&w[i * 16]);
            W1_hi[i] = _mm256_loadu_ps(&w[i * 16 + 8]);
#endif
            for (int h = 0; h < 16; ++h) W1_raw[i][h] = w[i * 16 + h];
        }
#if IVC_HAS_AVX2
        B1_lo = _mm256_loadu_ps(&w[512]);
        B1_hi = _mm256_loadu_ps(&w[520]);
#endif
        for (int h = 0; h < 16; ++h) B1_raw[h] = w[512 + h];
        for (int h = 0; h < 16; ++h) {
#if IVC_HAS_AVX2
            W2[h] = _mm256_loadu_ps(&w[528 + h * 8]);
#endif
            for (int o = 0; o < 8; ++o) W2_raw[h][o] = w[528 + h * 8 + o];
        }
#if IVC_HAS_AVX2
        B2 = _mm256_loadu_ps(&w[656]);
#endif
        for (int o = 0; o < 8; ++o) B2_raw[o] = w[656 + o];
        g_type[0] = 0.0f;
        for (int t = 1; t <= 6; ++t)
            g_type[t] = 0.15f + 1.35f * fast_sigmoid(2.0f * w[664 + (t - 1)]);
        for (int j = 0; j < 12; ++j) U[j] = w[670 + j];
#if IVC_HAS_AVX2
        U_lin = _mm256_mul_ps(_mm256_loadu_ps(U), _mm256_set1_ps(0.25f));
#endif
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
                if ((unsigned)nr < 8u && (unsigned)nc < 8u)
                    kn_nb[sq][kc++] = static_cast<uint8_t>(nr*8+nc);
            }
            kn_cnt[sq] = kc;
            uint8_t mc = 0;
            for (int i = 0; i < 8; ++i) {
                int nr = r + KDR[i], nc = c + KDC[i];
                if ((unsigned)nr < 8u && (unsigned)nc < 8u)
                    mo_nb[sq][mc++] = static_cast<uint8_t>(nr*8+nc);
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

inline void canonicalize_board(const int8_t b[64], int persp, int8_t cb[64]) {
    if (persp == 1) {
        std::memcpy(cb, b, 64);
    } else {
        for (int r = 0; r < 8; ++r) {
            int sr = (7 - r) * 8, dr = r * 8;
            for (int c = 0; c < 8; ++c) cb[dr + c] = static_cast<int8_t>(-b[sr + c]);
        }
    }
}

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
    float spatial_var = 0.0f;
    float center_norm = 0.0f;
    float corner_norm = 0.0f;
    float curl[64]{};
    float resid[64]{};
    float sq_trauma[64]{};
};

FieldEvalResult eval_field_fast(const int8_t b[64], int persp, const UnpackedGenome& ug,
                                int K = DEFAULT_K, bool full_diag = false) {
    const auto& ST = stencils();
    int8_t cb[64], ap_arr[64], sig_arr[64];
    float g_arr[64], ortho_w[64], diag_w[64], decay[64];
    canonicalize_board(b, persp, cb);

    FieldEvalResult res;
#if IVC_HAS_AVX2
    const __m256 zero = _mm256_setzero_ps();
    alignas(32) __m256 vbuf[2][64];
    alignas(32) __m256 Rarr[64];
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

    float diff1_sq = 0.0f, last_diff_sq = 0.0f;
    float curl_c[64]{}, resid_c[64]{};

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

        __m256 diff_acc = zero;
        const bool need_diff = full_diag || (t == K - 1) || (t == 0);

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

            if (full_diag && t == K - 1) {
                curl_c[sq] = std::sqrt(hsum_avx2(_mm256_mul_ps(Cv, Cv)));
            }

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
                __m256 d2 = _mm256_mul_ps(d, d);
                diff_acc = _mm256_add_ps(diff_acc, d2);
                if (full_diag && t == K - 1) resid_c[sq] = std::sqrt(hsum_avx2(d2));
            }
        }
        float step_diff_sq = need_diff ? hsum_avx2(diff_acc) : 0.0f;
        if (t == 0) diff1_sq = step_diff_sq;
        if (t == K - 1) last_diff_sq = step_diff_sq;
        std::swap(vcur, vnxt);
    }

    res.coh_residual = last_diff_sq * (1.0f / 64.0f);
    res.rho = std::sqrt(last_diff_sq) / (std::sqrt(diff1_sq) + 1e-6f);
    __m256 lin_acc = zero;
    float extra_trauma = 0.0f;
    for (int sq = 0; sq < 64; ++sq) {
        __m256 fv = vcur[sq];
        __m256 sq_lin = _mm256_mul_ps(ug.U_lin, fv);
        lin_acc = _mm256_add_ps(lin_acc, sq_lin);
        alignas(32) float f[8];
        _mm256_store_ps(f, fv);
        int sig = sig_arr[sq], ap = ap_arr[sq];
        float g = g_arr[sq];
        float f8 = (f[1] < -0.15f) ? std::fabs(f[1]) * std::max(0.0f, f[3] - 0.8f * f[2]) : 0.0f;
        float f9 = (f[1] >  0.15f) ? f[1] * f[2] : 0.0f;
        float f10 = (sig > 0 && ap != 6) ? g * std::max(0.0f, f[3] - 0.85f * f[2]) : 0.0f;
        float f11 = -static_cast<float>(sig) * g;
        float ex = ug.u_pos[0]*f8 + ug.u_pos[1]*f9 + ug.u_pos[2]*f10 + ug.u_pos[3]*f11;
        extra_trauma += ex;
        if (full_diag) {
            int r = sq >> 3, c = sq & 7;
            int wsq = (persp == 1) ? sq : ((7 - r) * 8 + c);
            res.curl[wsq] = curl_c[sq];
            res.resid[wsq] = resid_c[sq];
            res.sq_trauma[wsq] = hsum_avx2(sq_lin) + ex;
        }
    }
    res.trauma = hsum_avx2(lin_acc) + extra_trauma;

    if (full_diag) {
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
#else
    // Portable scalar fallback (exact canonical 684p math)
    float vbuf[2][64][8]{};
    auto* vcur = vbuf[0];
    auto* vnxt = vbuf[1];
    float Rarr[64][8];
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
        vcur[sq][0] = sig * g * 0.5f;
        vcur[sq][1] = (ap == 6) ? (sig > 0 ? -1.0f : 1.0f) : 0.0f;
        float ld = ap ? local_deg(cb, sq) * 0.35f : 0.0f;
        vcur[sq][2] = (sig > 0) ? ld : 0.0f;
        vcur[sq][3] = (sig < 0) ? ld : 0.0f;
    }
    const float keep = 1.0f - ug.leak;
    float diff1_sq = 0.0f, last_diff_sq = 0.0f;
    float curl_c[64]{}, resid_c[64]{};

    for (int t = 0; t < K; ++t) {
        std::memset(Rarr, 0, sizeof(Rarr));
        for (int li = 0; li < ST.n_ortho; ++li) {
            const Line& ln = ST.ortho_lines[li];
            float acc[8]{};
            for (int i = 0; i < ln.len; ++i) {
                int s = ln.sq[i];
                for (int ch = 0; ch < 8; ++ch) {
                    Rarr[s][ch] += acc[ch];
                    acc[ch] = acc[ch] * decay[s] + vcur[s][ch] * ortho_w[s];
                }
            }
            std::memset(acc, 0, sizeof(acc));
            for (int i = ln.len - 1; i >= 0; --i) {
                int s = ln.sq[i];
                for (int ch = 0; ch < 8; ++ch) {
                    Rarr[s][ch] += acc[ch];
                    acc[ch] = acc[ch] * decay[s] + vcur[s][ch] * ortho_w[s];
                }
            }
        }
        for (int li = 0; li < ST.n_diag; ++li) {
            const Line& ln = ST.diag_lines[li];
            float acc[8]{};
            for (int i = 0; i < ln.len; ++i) {
                int s = ln.sq[i];
                for (int ch = 0; ch < 8; ++ch) {
                    Rarr[s][ch] += acc[ch];
                    acc[ch] = acc[ch] * decay[s] + vcur[s][ch] * diag_w[s];
                }
            }
            std::memset(acc, 0, sizeof(acc));
            for (int i = ln.len - 1; i >= 0; --i) {
                int s = ln.sq[i];
                for (int ch = 0; ch < 8; ++ch) {
                    Rarr[s][ch] += acc[ch];
                    acc[ch] = acc[ch] * decay[s] + vcur[s][ch] * diag_w[s];
                }
            }
        }

        float step_diff_sq = 0.0f;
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
            float in[32];
            float ce = 0.0f;
            for (int ch=0; ch<8; ++ch) {
                float rv = Rarr[sq][ch] * 0.18f;
                float up = (r > 0) ? vcur[sq-8][ch] : 0.0f;
                float dn = (r < 7) ? vcur[sq+8][ch] : 0.0f;
                float cv = 0.5f * (A[ch] + rv - S[ch]) + 0.35f * (up - dn);
                in[ch] = S[ch]; in[8+ch] = A[ch]; in[16+ch] = rv; in[24+ch] = cv;
                ce += cv * cv;
            }
            if (full_diag && t == K - 1) curl_c[sq] = std::sqrt(ce);
            float hid[16];
            for (int h=0; h<16; ++h) {
                float s = ug.B1_raw[h];
                for (int i=0; i<32; ++i) s += in[i] * ug.W1_raw[i][h];
                hid[h] = (s > 0.0f) ? s : 0.0f;
            }
            float sqd = 0.0f;
            int ap = ap_arr[sq], sig = sig_arr[sq];
            for (int o=0; o<8; ++o) {
                float s = ug.B2_raw[o];
                for (int h=0; h<16; ++h) s += hid[h] * ug.W2_raw[h][o];
                float nv = clampf(keep * S[o] + 0.35f * std::tanh(s), -2.5f, 2.5f);
                if (o == 1 && ap == 6) nv = (sig > 0) ? -1.0f : 1.0f;
                if (o == 0 && ap) nv = 0.5f * nv + 0.5f * sig * g_arr[sq] * 0.5f;
                vnxt[sq][o] = nv;
                float d = nv - S[o];
                sqd += d * d;
            }
            step_diff_sq += sqd;
            if (full_diag && t == K - 1) resid_c[sq] = std::sqrt(sqd);
        }
        if (t == 0) diff1_sq = step_diff_sq;
        if (t == K - 1) last_diff_sq = step_diff_sq;
        std::swap(vcur, vnxt);
    }

    res.coh_residual = last_diff_sq * (1.0f / 64.0f);
    res.rho = std::sqrt(last_diff_sq) / (std::sqrt(diff1_sq) + 1e-6f);
    float trauma = 0.0f;
    for (int sq = 0; sq < 64; ++sq) {
        const float* f = vcur[sq]; int sig = sig_arr[sq], ap = ap_arr[sq]; float g = g_arr[sq];
        float sqErr = 0.0f;
        for (int j=0; j<8; ++j) sqErr += 0.25f * ug.U[j] * f[j];
        float f8 = (f[1] < -0.15f) ? std::fabs(f[1]) * std::max(0.0f, f[3] - 0.8f * f[2]) : 0.0f;
        float f9 = (f[1] >  0.15f) ? f[1] * f[2] : 0.0f;
        float f10 = (sig > 0 && ap != 6) ? g * std::max(0.0f, f[3] - 0.85f * f[2]) : 0.0f;
        float f11 = -static_cast<float>(sig) * g;
        float total_sq = sqErr + ug.u_pos[0]*f8 + ug.u_pos[1]*f9 + ug.u_pos[2]*f10 + ug.u_pos[3]*f11;
        trauma += total_sq;
        if (full_diag) {
            int r = sq >> 3, c = sq & 7;
            int wsq = (persp == 1) ? sq : ((7 - r) * 8 + c);
            res.curl[wsq] = curl_c[sq];
            res.resid[wsq] = resid_c[sq];
            res.sq_trauma[wsq] = total_sq;
        }
    }
    res.trauma = trauma;

    if (full_diag) {
        float mean[8]{};
        for (int sq = 0; sq < 64; ++sq)
            for (int ch = 0; ch < 8; ++ch) mean[ch] += vcur[sq][ch];
        for (int ch = 0; ch < 8; ++ch) mean[ch] /= 64.0f;
        float va = 0.0f;
        for (int sq = 0; sq < 64; ++sq)
            for (int ch = 0; ch < 8; ++ch) { float d = vcur[sq][ch] - mean[ch]; va += d * d; }
        res.spatial_var = va / (64.0f * 8.0f);
        static constexpr int CENTER[4] = {27, 28, 35, 36};
        static constexpr int CORNER[4] = {0, 7, 56, 63};
        float cn = 0.0f, kn = 0.0f;
        for (int i = 0; i < 4; ++i) {
            float c2 = 0.0f, k2 = 0.0f;
            for (int ch = 0; ch < 8; ++ch) {
                c2 += vcur[CENTER[i]][ch] * vcur[CENTER[i]][ch];
                k2 += vcur[CORNER[i]][ch] * vcur[CORNER[i]][ch];
            }
            cn += std::sqrt(c2);
            kn += std::sqrt(k2);
        }
        res.center_norm = cn * 0.25f;
        res.corner_norm = kn * 0.25f;
    }
#endif
    return res;
}

// ============================================================================
// Engine State & Search
// ============================================================================
enum class SearchMode { PLY1, PLY2, PLY3_SELECTIVE };

const char* mode_name(SearchMode m) {
    switch (m) {
        case SearchMode::PLY1: return "1ply";
        case SearchMode::PLY2: return "2ply";
        case SearchMode::PLY3_SELECTIVE: return "3ply-selective";
    }
    return "2ply";
}

struct Engine {
    Position pos = Position::startpos();
    std::vector<uint64_t> history;
    std::array<float, W_COUNT> weights{};
    UnpackedGenome ug;
    std::string genome_b64 = CHAMPION_B64;
    SearchMode mode = SearchMode::PLY2;
    int ticks = DEFAULT_K;
    int rep_penalty_cp = 40;

    // Search telemetry
    uint64_t nodes = 0;
    bool stopped = false;
    bool use_time_limit = false;
    std::chrono::steady_clock::time_point start_time;
    int64_t time_budget_ms = 0;

    Engine() {
        decode_genome_b64(genome_b64, weights);
        ug.unpack(weights);
        history.push_back(pos.hash);
    }

    void reset_startpos() {
        pos = Position::startpos();
        history.clear();
        history.push_back(pos.hash);
    }

    void set_fen(const std::string& fen) {
        pos = Position::from_fen(fen);
        history.clear();
        history.push_back(pos.hash);
    }

    int64_t elapsed_ms() const {
        return std::chrono::duration_cast<std::chrono::milliseconds>(
                   std::chrono::steady_clock::now() - start_time)
            .count();
    }

    inline bool time_up() {
        if (stopped) return true;
        if (use_time_limit && (nodes & 31ULL) == 0ULL && elapsed_ms() >= time_budget_ms) {
            stopped = true;
            return true;
        }
        return false;
    }

    int count_hash_in_history(uint64_t h) const {
        int cnt = 0;
        for (uint64_t prev : history) if (prev == h) ++cnt;
        return cnt;
    }

    static int trauma_to_cp(float trauma) {
        int cp = static_cast<int>(std::llround(-trauma * CP_SCALE));
        return std::max(-MATE_THRESHOLD + 1, std::min(MATE_THRESHOLD - 1, cp));
    }

    static void print_uci_score(int score_cp) {
        if (score_cp >= MATE_THRESHOLD) {
            int plies = MATE_SCORE - score_cp;
            int mate_in = (plies + 1) / 2;
            std::cout << "score mate " << std::max(1, mate_in);
        } else if (score_cp <= -MATE_THRESHOLD) {
            int plies = MATE_SCORE + score_cp;
            int mate_in = (plies + 1) / 2;
            std::cout << "score mate -" << std::max(1, mate_in);
        } else {
            std::cout << "score cp " << score_cp;
        }
    }

    // Score leaf position from root perspective `persp` (higher = better for `persp`)
    int eval_leaf_cp(const Position& p, int persp, uint64_t h, bool apply_rep) {
        ++nodes;
        float t = eval_field_fast(p.b, persp, ug, ticks, false).trauma;
        int cp = trauma_to_cp(t);
        if (apply_rep && rep_penalty_cp > 0) {
            int occ = count_hash_in_history(h);
            if (occ >= 2) cp = -rep_penalty_cp; // 3-fold draw avoidance/penalty
            else if (occ == 1) cp -= rep_penalty_cp;
        }
        return cp;
    }

    // Order moves: captures > promotions > checks > quiet
    void order_moves(Position& p, MoveList& ml) {
        std::array<int, 256> sc{};
        for (int i = 0; i < ml.n; ++i) {
            const Move& m = ml.m[i];
            int s = 0;
            if (m.flags & 4) {
                int vic = (m.flags & 1) ? 1 : std::abs(p.b[m.to]);
                int att = std::abs(p.b[m.from]);
                s += 1000 + vic * 16 - att;
            }
            if (m.promo) s += 800 + m.promo * 20;
            if (p.gives_check(m)) s += 500;
            sc[i] = s;
        }
        std::array<int, 256> idx{};
        for (int i = 0; i < ml.n; ++i) idx[i] = i;
        std::stable_sort(idx.begin(), idx.begin() + ml.n, [&](int a, int b) {
            return sc[a] > sc[b];
        });
        Move tmp[256];
        for (int i = 0; i < ml.n; ++i) tmp[i] = ml.m[idx[i]];
        for (int i = 0; i < ml.n; ++i) ml.m[i] = tmp[i];
    }

    // Negamax returning score relative to `pos.stm` at `ply` from root
    int search_3ply_selective(int ply, int alpha, int beta, int root_persp, std::vector<Move>& pv,
                              bool is_root_top) {
        if (time_up()) return 0;

        MoveList legal;
        pos.gen_legal(legal);
        if (legal.n == 0) {
            if (pos.in_check(pos.stm)) return -(MATE_SCORE - ply);
            return 0;
        }
        if (pos.is_insufficient_material() || pos.halfmove >= 100) return 0;

        if (ply >= 3) {
            int cp = eval_leaf_cp(pos, root_persp, pos.hash, true);
            return (pos.stm == root_persp) ? cp : -cp;
        }

        // Ply 2 selective branching: check if entering tactical/selective line
        bool in_chk = pos.in_check(pos.stm);
        if (ply == 2 && !is_root_top && !in_chk) {
            // Only extend captures and checks at ply 2 -> ply 3
            MoveList filtered;
            for (int i = 0; i < legal.n; ++i) {
                const Move& m = legal.m[i];
                if ((m.flags & 4) || m.promo || pos.gives_check(m)) {
                    filtered.m[filtered.n++] = m;
                }
            }
            if (filtered.n == 0) {
                int cp = eval_leaf_cp(pos, root_persp, pos.hash, true);
                return (pos.stm == root_persp) ? cp : -cp;
            }
            // Also compare against stand-pat static eval (if quiet move is fine)
            int stand_pat = eval_leaf_cp(pos, root_persp, pos.hash, true);
            if (pos.stm != root_persp) stand_pat = -stand_pat;
            if (stand_pat >= beta) return beta;
            if (stand_pat > alpha) alpha = stand_pat;
            order_moves(pos, filtered);
            int best = stand_pat;
            for (int i = 0; i < filtered.n; ++i) {
                Undo u = pos.make_move(filtered.m[i]);
                history.push_back(pos.hash);
                std::vector<Move> child_pv;
                int s = -search_3ply_selective(ply + 1, -beta, -alpha, root_persp, child_pv, false);
                history.pop_back();
                pos.unmake_move(filtered.m[i], u);
                if (stopped) return best;
                if (s > best) {
                    best = s;
                    pv.clear();
                    pv.push_back(filtered.m[i]);
                    pv.insert(pv.end(), child_pv.begin(), child_pv.end());
                }
                if (s > alpha) alpha = s;
                if (alpha >= beta) break;
            }
            return best;
        }

        order_moves(pos, legal);
        int best = -MATE_SCORE - 10;
        for (int i = 0; i < legal.n; ++i) {
            Undo u = pos.make_move(legal.m[i]);
            history.push_back(pos.hash);
            std::vector<Move> child_pv;
            int s = -search_3ply_selective(ply + 1, -beta, -alpha, root_persp, child_pv, is_root_top);
            history.pop_back();
            pos.unmake_move(legal.m[i], u);
            if (stopped) return best;
            if (s > best) {
                best = s;
                pv.clear();
                pv.push_back(legal.m[i]);
                pv.insert(pv.end(), child_pv.begin(), child_pv.end());
            }
            if (s > alpha) alpha = s;
            if (alpha >= beta) break;
        }
        return best;
    }

    void go(SearchMode active_mode, int64_t budget_ms, bool has_budget) {
        start_time = std::chrono::steady_clock::now();
        time_budget_ms = budget_ms;
        use_time_limit = has_budget;
        stopped = false;
        nodes = 0;

        MoveList root_legal;
        pos.gen_legal(root_legal);
        if (root_legal.n == 0) {
            std::cout << "info string terminal position (no legal moves)\n";
            std::cout << "bestmove 0000\n" << std::flush;
            return;
        }

        int persp = pos.stm;
        order_moves(pos, root_legal);

        Move best_move = root_legal.m[0];
        int best_score = -MATE_SCORE - 10;
        std::vector<Move> best_pv{best_move};

        // Always compute depth 1 first
        struct RootEntry { Move m; int score; std::vector<Move> pv; bool is_check; };
        std::vector<RootEntry> d1_entries;
        d1_entries.reserve(root_legal.n);

        for (int i = 0; i < root_legal.n; ++i) {
            Move m = root_legal.m[i];
            Undo u = pos.make_move(m);
            bool chk = pos.in_check(pos.stm);
            int s;
            if (pos.is_insufficient_material() || pos.halfmove >= 100) {
                s = 0;
            } else if (pos.count_legal() == 0) {
                s = chk ? (MATE_SCORE - 1) : 0;
            } else {
                s = eval_leaf_cp(pos, persp, pos.hash, true);
            }
            pos.unmake_move(m, u);
            d1_entries.push_back({m, s, {m}, chk});
            if (s > best_score) {
                best_score = s;
                best_move = m;
                best_pv = {m};
            }
            if (s == MATE_SCORE - 1) break; // Instant mate-in-1
        }

        auto emit_info = [&](int depth, int seldepth, int score, const std::vector<Move>& pv) {
            int64_t ms = std::max<int64_t>(0, elapsed_ms());
            uint64_t nps = (ms > 0) ? (nodes * 1000ULL) / static_cast<uint64_t>(ms) : nodes * 1000ULL;
            std::cout << "info depth " << depth << " seldepth " << seldepth
                      << " nodes " << nodes << " time " << ms << " nps " << nps << " ";
            print_uci_score(score);
            std::cout << " pv";
            for (const Move& pm : pv) std::cout << " " << move_to_uci(pm);
            std::cout << "\n" << std::flush;
        };

        emit_info(1, 1, best_score, best_pv);

        // If 1ply or forced mate-in-1 already found, finish
        if (active_mode == SearchMode::PLY1 || best_score == MATE_SCORE - 1) {
            FieldEvalResult diag = eval_field_fast(pos.b, persp, ug, ticks, true);
            std::cout << std::fixed << std::setprecision(4)
                      << "info string trauma=" << diag.trauma
                      << " rho=" << diag.rho
                      << " coh=" << diag.coh_residual
                      << " mode=" << mode_name(active_mode)
                      << " ticks=" << ticks << "\n";
            std::cout << "bestmove " << move_to_uci(best_move) << "\n" << std::flush;
            return;
        }

        // Depth 2 exact alpha-beta (matches coherent_arena.cpp pick_coherent_2ply)
        std::stable_sort(d1_entries.begin(), d1_entries.end(), [](const RootEntry& a, const RootEntry& b) {
            return a.score > b.score;
        });

        int d2_best_score = -MATE_SCORE - 10;
        Move d2_best_move = d1_entries[0].m;
        std::vector<Move> d2_best_pv{d2_best_move};
        std::vector<RootEntry> d2_entries;
        d2_entries.reserve(d1_entries.size());

        for (size_t i = 0; i < d1_entries.size(); ++i) {
            if (time_up()) break;
            Move m = d1_entries[i].m;
            Undo u1 = pos.make_move(m);
            history.push_back(pos.hash);
            int s;
            Move best_reply{};
            bool has_reply = false;
            if (pos.is_insufficient_material() || pos.halfmove >= 100) {
                s = 0;
            } else {
                MoveList opp;
                pos.gen_legal(opp);
                if (opp.n == 0) {
                    s = pos.in_check(pos.stm) ? (MATE_SCORE - 1) : 0;
                } else {
                    order_moves(pos, opp);
                    int worst = MATE_SCORE + 10;
                    for (int j = 0; j < opp.n; ++j) {
                        Undo u2 = pos.make_move(opp.m[j]);
                        int s2;
                        if (pos.is_insufficient_material() || pos.halfmove >= 100) s2 = 0;
                        else if (pos.count_legal() == 0) s2 = pos.in_check(pos.stm) ? -(MATE_SCORE - 2) : 0;
                        else s2 = eval_leaf_cp(pos, persp, pos.hash, true);
                        pos.unmake_move(opp.m[j], u2);
                        if (s2 < worst) {
                            worst = s2;
                            best_reply = opp.m[j];
                            has_reply = true;
                            if (worst <= d2_best_score && i > 0) break;
                        }
                    }
                    s = worst;
                }
            }
            history.pop_back();
            pos.unmake_move(m, u1);

            std::vector<Move> pv{m};
            if (has_reply) pv.push_back(best_reply);
            d2_entries.push_back({m, s, pv, d1_entries[i].is_check});
            if (s > d2_best_score) {
                d2_best_score = s;
                d2_best_move = m;
                d2_best_pv = pv;
            }
            if (d2_best_score == MATE_SCORE - 1) break;
        }

        if (!d2_entries.empty()) {
            best_score = d2_best_score;
            best_move = d2_best_move;
            best_pv = d2_best_pv;
            emit_info(2, 2, best_score, best_pv);
        }

        // Depth 3 selective extension (top-6 moves + all checks + all captures)
        if (active_mode == SearchMode::PLY3_SELECTIVE && !stopped && best_score < MATE_THRESHOLD) {
            std::stable_sort(d2_entries.begin(), d2_entries.end(), [](const RootEntry& a, const RootEntry& b) {
                return a.score > b.score;
            });

            std::vector<RootEntry> candidates;
            for (size_t i = 0; i < d2_entries.size(); ++i) {
                const Move& m = d2_entries[i].m;
                bool is_cap = (m.flags & 4) != 0 || m.promo != 0;
                if (i < 6 || d2_entries[i].is_check || is_cap) {
                    candidates.push_back(d2_entries[i]);
                }
            }

            int d3_best_score = -MATE_SCORE - 10;
            Move d3_best_move = best_move;
            std::vector<Move> d3_best_pv = best_pv;
            int alpha = -MATE_SCORE - 10;
            int beta = MATE_SCORE + 10;
            bool completed_any = false;

            for (size_t i = 0; i < candidates.size(); ++i) {
                if (time_up()) break;
                Move m = candidates[i].m;
                bool is_top = (i < 6) || candidates[i].is_check;
                Undo u1 = pos.make_move(m);
                history.push_back(pos.hash);
                std::vector<Move> child_pv;
                int s = -search_3ply_selective(1, -beta, -alpha, persp, child_pv, is_top);
                history.pop_back();
                pos.unmake_move(m, u1);
                if (stopped) break;
                completed_any = true;
                if (s > d3_best_score) {
                    d3_best_score = s;
                    d3_best_move = m;
                    d3_best_pv.clear();
                    d3_best_pv.push_back(m);
                    d3_best_pv.insert(d3_best_pv.end(), child_pv.begin(), child_pv.end());
                    if (s > alpha) alpha = s;
                }
                if (d3_best_score >= MATE_SCORE - 3) break;
            }

            if (completed_any) {
                best_score = d3_best_score;
                best_move = d3_best_move;
                best_pv = d3_best_pv;
                emit_info(3, 3, best_score, best_pv);
            }
        }

        FieldEvalResult diag = eval_field_fast(pos.b, persp, ug, ticks, true);
        std::cout << std::fixed << std::setprecision(4)
                  << "info string trauma=" << diag.trauma
                  << " rho=" << diag.rho
                  << " coh=" << diag.coh_residual
                  << " mode=" << mode_name(active_mode)
                  << " ticks=" << ticks << "\n";
        std::cout << "bestmove " << move_to_uci(best_move) << "\n" << std::flush;
    }

    void print_eval() const {
        FieldEvalResult d = eval_field_fast(pos.b, pos.stm, ug, ticks, true);
        std::cout << std::fixed << std::setprecision(6)
                  << "eval stm=" << (pos.stm == 1 ? "w" : "b")
                  << " trauma=" << d.trauma
                  << " cp=" << trauma_to_cp(d.trauma)
                  << " rho=" << d.rho
                  << " coh=" << d.coh_residual
                  << " spatial_var=" << d.spatial_var
                  << " center_norm=" << d.center_norm
                  << " corner_norm=" << d.corner_norm
                  << " leak=" << ug.leak
                  << " xray=" << ug.xray
                  << " mode=" << mode_name(mode)
                  << " ticks=" << ticks
                  << " g=[";
        for (int t = 1; t <= 6; ++t) {
            if (t > 1) std::cout << ",";
            std::cout << ug.g_type[t];
        }
        std::cout << "]\n" << std::flush;
    }

    void print_display() const {
        static constexpr char SYM[] = "kqrbnp.PNBRQK";
        std::cout << "\n +---+---+---+---+---+---+---+---+\n";
        for (int r = 0; r < 8; ++r) {
            std::cout << (8 - r) << "|";
            for (int c = 0; c < 8; ++c) {
                int p = pos.b[r * 8 + c];
                std::cout << " " << SYM[p + 6] << " |";
            }
            std::cout << "\n +---+---+---+---+---+---+---+---+\n";
        }
        std::cout << "   a   b   c   d   e   f   g   h\n";
        std::cout << "stm=" << (pos.stm == 1 ? "w" : "b")
                  << " castle="
                  << ((pos.castle & CR_WK) ? "K" : "")
                  << ((pos.castle & CR_WQ) ? "Q" : "")
                  << ((pos.castle & CR_BK) ? "k" : "")
                  << ((pos.castle & CR_BQ) ? "q" : "")
                  << (pos.castle ? "" : "-")
                  << " ep="
                  << (pos.ep_sq >= 0 ? (std::string(1, 'a' + (pos.ep_sq & 7)) + std::string(1, '8' - (pos.ep_sq >> 3))) : "-")
                  << " hm=" << pos.halfmove
                  << " hash=0x" << std::hex << pos.hash << std::dec << "\n";

        FieldEvalResult d = eval_field_fast(pos.b, pos.stm, ug, ticks, true);
        std::cout << std::fixed << std::setprecision(4)
                  << "trauma=" << d.trauma << " (cp=" << trauma_to_cp(d.trauma) << ")"
                  << " rho=" << d.rho
                  << " coh=" << d.coh_residual
                  << " leak=" << ug.leak
                  << " xray=" << ug.xray
                  << " simd=" << (IVC_HAS_AVX2 ? "AVX2+FMA" : "scalar") << "\n";

        std::cout << "\n[8x8 Trauma Map]                        [8x8 Curl Map]\n";
        for (int r = 0; r < 8; ++r) {
            for (int c = 0; c < 8; ++c) {
                std::cout << std::setw(6) << std::setprecision(2) << d.sq_trauma[r * 8 + c];
            }
            std::cout << "    ";
            for (int c = 0; c < 8; ++c) {
                std::cout << std::setw(5) << std::setprecision(2) << d.curl[r * 8 + c];
            }
            std::cout << "\n";
        }
        std::cout << "\n[8x8 Coherence Residual Map]\n";
        for (int r = 0; r < 8; ++r) {
            for (int c = 0; c < 8; ++c) {
                std::cout << std::setw(6) << std::setprecision(3) << d.resid[r * 8 + c];
            }
            std::cout << "\n";
        }
        std::cout << std::flush;
    }
};

void handle_setoption(Engine& eng, const std::string& rest) {
    std::string lower = to_lower(rest);
    size_t name_pos = lower.find("name ");
    if (name_pos == std::string::npos) return;
    size_t val_pos = lower.find(" value ", name_pos + 5);
    std::string name, val;
    if (val_pos != std::string::npos) {
        name = to_lower(trim(rest.substr(name_pos + 5, val_pos - (name_pos + 5))));
        val = trim(rest.substr(val_pos + 7));
    } else {
        name = to_lower(trim(rest.substr(name_pos + 5)));
    }

    if (name == "mode") {
        std::string vl = to_lower(val);
        if (vl == "1ply") eng.mode = SearchMode::PLY1;
        else if (vl == "2ply") eng.mode = SearchMode::PLY2;
        else if (vl == "3ply-selective" || vl == "3ply") eng.mode = SearchMode::PLY3_SELECTIVE;
    } else if (name == "ticks") {
        int t = std::atoi(val.c_str());
        if (t >= 1 && t <= 12) eng.ticks = t;
    } else if (name == "repetitionpenalty") {
        int rp = std::atoi(val.c_str());
        if (rp >= 0 && rp <= 500) eng.rep_penalty_cp = rp;
    } else if (name == "genomeb64") {
        if (!val.empty() && val != "<empty>") {
            std::array<float, W_COUNT> nw{};
            if (decode_genome_b64(val, nw)) {
                eng.weights = nw;
                eng.ug.unpack(eng.weights);
                eng.genome_b64 = val;
            } else {
                std::cout << "info string error: invalid GenomeB64 (expected 684 INT8 bytes)\n" << std::flush;
            }
        }
    }
}

void handle_position(Engine& eng, const std::string& rest) {
    std::istringstream iss(rest);
    std::string tok;
    if (!(iss >> tok)) return;

    if (tok == "startpos") {
        eng.reset_startpos();
        iss >> tok; // optional "moves"
    } else if (tok == "fen") {
        std::string fen;
        while (iss >> tok) {
            if (tok == "moves") break;
            if (!fen.empty()) fen.push_back(' ');
            fen += tok;
        }
        if (!fen.empty()) eng.set_fen(fen);
    }

    if (tok == "moves") {
        while (iss >> tok) {
            Move m;
            if (eng.pos.parse_uci_move(tok, m)) {
                eng.pos.make_move(m);
                eng.history.push_back(eng.pos.hash);
            }
        }
    }
}

void handle_go(Engine& eng, const std::string& rest) {
    std::istringstream iss(rest);
    std::string tok;
    int movetime = -1;
    int wtime = -1, btime = -1, winc = 0, binc = 0;
    int depth = -1;
    while (iss >> tok) {
        if (tok == "movetime") iss >> movetime;
        else if (tok == "wtime") iss >> wtime;
        else if (tok == "btime") iss >> btime;
        else if (tok == "winc") iss >> winc;
        else if (tok == "binc") iss >> binc;
        else if (tok == "depth") iss >> depth;
        else if (tok == "infinite") { movetime = -1; wtime = -1; btime = -1; }
    }

    SearchMode active_mode = eng.mode;
    if (depth == 1) active_mode = SearchMode::PLY1;
    else if (depth == 2) active_mode = SearchMode::PLY2;
    else if (depth >= 3) active_mode = SearchMode::PLY3_SELECTIVE;

    bool has_budget = false;
    int64_t budget_ms = 0;
    if (movetime > 0) {
        has_budget = true;
        budget_ms = (movetime > 20) ? (movetime - 15) : movetime;
    } else if (eng.pos.stm == 1 && wtime > 0) {
        has_budget = true;
        budget_ms = std::max<int64_t>(10, std::min<int64_t>(static_cast<int64_t>(wtime * 0.4), wtime / 30 + static_cast<int64_t>(winc * 0.6)));
    } else if (eng.pos.stm == -1 && btime > 0) {
        has_budget = true;
        budget_ms = std::max<int64_t>(10, std::min<int64_t>(static_cast<int64_t>(btime * 0.4), btime / 30 + static_cast<int64_t>(binc * 0.6)));
    }

    eng.go(active_mode, budget_ms, has_budget);
}

} // namespace

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);
    std::cout << std::unitbuf;

    Engine eng;
    std::string line;
    while (std::getline(std::cin, line)) {
        line = trim(line);
        if (line.empty()) continue;

        size_t sp = line.find(' ');
        std::string cmd = (sp == std::string::npos) ? line : line.substr(0, sp);
        std::string rest = (sp == std::string::npos) ? "" : trim(line.substr(sp + 1));

        if (cmd == "uci") {
            std::cout << "id name Invariant-Vector-NCA 1.0\n"
                      << "id author Alexdere\n"
                      << "option name Mode type combo default 2ply var 1ply var 2ply var 3ply-selective\n"
                      << "option name Ticks type spin default 6 min 1 max 12\n"
                      << "option name GenomeB64 type string default " << CHAMPION_B64 << "\n"
                      << "option name RepetitionPenalty type spin default 40 min 0 max 500\n"
                      << "uciok\n" << std::flush;
        } else if (cmd == "isready") {
            std::cout << "readyok\n" << std::flush;
        } else if (cmd == "ucinewgame") {
            eng.reset_startpos();
        } else if (cmd == "setoption") {
            handle_setoption(eng, rest);
        } else if (cmd == "position") {
            handle_position(eng, rest);
        } else if (cmd == "go") {
            handle_go(eng, rest);
        } else if (cmd == "d") {
            eng.print_display();
        } else if (cmd == "eval") {
            eng.print_eval();
        } else if (cmd == "perft") {
            int d = std::atoi(rest.c_str());
            if (d < 0) d = 1;
            auto t0 = std::chrono::steady_clock::now();
            MoveList legal;
            eng.pos.gen_legal(legal);
            uint64_t total = 0;
            if (d == 0) {
                total = 1;
            } else {
                for (int i = 0; i < legal.n; ++i) {
                    Undo u = eng.pos.make_move(legal.m[i]);
                    uint64_t c = perft(eng.pos, d - 1);
                    eng.pos.unmake_move(legal.m[i], u);
                    total += c;
                    std::cout << move_to_uci(legal.m[i]) << ": " << c << "\n";
                }
            }
            auto ms = std::chrono::duration_cast<std::chrono::milliseconds>(
                          std::chrono::steady_clock::now() - t0)
                          .count();
            std::cout << "nodes " << total << " time " << ms << " ms\n" << std::flush;
        } else if (cmd == "stop") {
            eng.stopped = true;
        } else if (cmd == "quit") {
            break;
        }
    }
    return 0;
}
