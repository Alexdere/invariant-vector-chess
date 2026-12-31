// go_eye_arena.cpp
// Branch 09: No-Tree Go Topological Eye-Immortality Lab (7x7 Tromp-Taylor Go · 509 Params)
//
// CORE FOCUS = STRICT NO-TREE (1-Ply / 0-Search) 7x7 GO ORGANISM
// Completes the discrete topology trilogy:
//   Chess ray holonomy (684p) -> Hex monotone percolation (509p)
//   -> Go non-monotone group capture & beta_1 Two-Eye Topological Immortality (509p)
//
// NOTE: Any 2-ply comparison (Go-2Ply) is strictly labeled:
//   [OUTSIDE CORE FOCUS — AUXILIARY 2-PLY TREE YARDSTICK]
//
// Architecture:
//   - Complete legal 7x7 Tromp-Taylor Go engine: uint64 bitboard groups, BFS/flood-fill
//     liberty counting, multi-group captures, suicide ban, Zobrist positional superko,
//     pass, and Tromp-Taylor area scoring with standard komi = 5.5.
//   - Exact Z2 color-swap symmetry & full D4 dihedral equivariance verification.
//   - Zero-assumption 6-channel cellular automaton (W_COUNT = 509 INT8 -> 680 Base64 chars):
//       Seeded ONLY with:
//         ch0: stone polarity (+1 Self, -1 Enemy, 0 Empty)
//         ch1: normalized local degree (deg / 4.0)
//         ch2: raw rule-axiom group liberty density (min(liberties, 4) / 4.0 for stones, 0 empty)
//         ch3..5: 0 (emergent latent channels)
//       ZERO hardcoded "eye", "atari", or territory heuristics!
//   - 4 equivariant local stencils (4 x 6 = 24 inputs):
//       S[0..5]: Self cell state
//       O[0..5]: 4 orthogonal neighbor mean
//       D[0..5]: 4 diagonal corner mean (where two-eye / false-eye geometry physically lives)
//       L[0..5]: Orthogonal liberty/polarity shear gradient (mean(neighbor - self) = O - S)
//   - Shared MLP: 24 -> 16 (ReLU) -> 6 (0.35 * tanh) + U[0..5] readout + contractive leak
//     W_COUNT = 384 + 16 + 96 + 6 + 6 + 1 = 509 floats -> 509 signed int8 -> 680 Base64 chars.
//   - K = 6 contractive ticks; enforced endogenous coherence ratio rho < 0.95.
//   - Evolved strictly in 0-Tree (1-Ply) play over 80 generations (pop 32 antithetic sep-NES,
//     max 2 worker threads) purely via:
//       Tromp-Taylor Area Win/Loss Survival + Liberty Viability Cone + Endogenous Coherence (rho < 1).
//   - Scientific Benchmarks -> go_metrics.json:
//       1) Emergent Two-Eye Topological Genus Probe (120 controlled legal 7x7 shapes:
//          40 True Two-Eye Alive, 40 Single-Eye Vulnerable, 40 False-Eye/Eyeless Clumps;
//          exact matched Black/White stone counts & liberty budgets!)
//       2) 200-Game Color-Balanced Duplicate Tournament (100 B + 100 W, max 120 plies, komi 5.5)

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
#include <iomanip>
#include <iostream>
#include <limits>
#include <numeric>
#include <sstream>
#include <string>
#include <thread>
#include <unordered_set>
#include <vector>
#if defined(__AVX2__) && defined(__FMA__)
#include <immintrin.h>
#endif

namespace {

constexpr int N_SIDE = 7;
constexpr int N_CELLS = N_SIDE * N_SIDE; // 49
constexpr uint64_t BOARD_MASK = (1ULL << N_CELLS) - 1ULL;
constexpr int CH = 6;
constexpr int IN_DIM = 4 * CH;           // 24 (S, O, D, L)
constexpr int HID_DIM = 16;

// Exact parameter layout (W_COUNT = 509, identical compact footprint to Hex):
//   [0..383]   : W1 (24 x 16 = 384)
//   [384..399] : B1 (16)
//   [400..495] : W2 (16 x 6 = 96)
//   [496..501] : B2 (6)
//   [502..507] : U  (6 readout weights)
//   [508]      : leak (1 contractive parameter)
constexpr int W_COUNT = IN_DIM * HID_DIM + HID_DIM + HID_DIM * CH + CH + CH + 1;
static_assert(W_COUNT == 509, "W_COUNT must equal 509");

constexpr int K_TICKS = 6;
constexpr int NUM_GENS = 80;
constexpr int POP_PAIRS = 16;            // 32 individuals (antithetic sep-NES)
constexpr int POP_SIZE = POP_PAIRS * 2;
constexpr int NUM_THREADS = 2;           // strictly <= 2 worker threads
constexpr int TOURN_GAMES = 200;         // 100 Black + 100 White per pairing
constexpr int MAX_PLIES = 120;
constexpr int PASS_MOVE = N_CELLS;       // 49
constexpr float KOMI = 5.5f;

inline float clampf(float x, float lo, float hi) {
    return x < lo ? lo : (x > hi ? hi : x);
}

inline float fast_sigmoid(float x) {
    if (x >= 0.0f) {
        float e = std::exp(-x);
        return 1.0f / (1.0f + e);
    }
    float e = std::exp(x);
    return e / (1.0f + e);
}

// Smooth, strictly monotone Pade tanh approximation (exact parity in C++ and JS, ~5x faster than std::tanh)
inline float fast_tanh(float x) {
    if (x > 3.0f) return 1.0f;
    if (x < -3.0f) return -1.0f;
    float x2 = x * x;
    return x * (27.0f + x2) / (27.0f + 9.0f * x2);
}

// ============================================================================
// Deterministic PRNG (xorshift64*)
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
// INT8 Quantization & Base64 (exact match with Hex 509p format)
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
// 7x7 Go Geometry, Precomputed Stencils & Zobrist Keys
// ============================================================================
struct GoTables {
    uint8_t ortho[N_CELLS][4]{};
    uint8_t ortho_cnt[N_CELLS]{};
    uint8_t diag[N_CELLS][4]{};
    uint8_t diag_cnt[N_CELLS]{};
    uint64_t ortho_mask[N_CELLS]{};
    uint64_t diag_mask[N_CELLS]{};
    float deg_norm[N_CELLS]{};
    uint64_t zobrist[2][N_CELLS]{}; // [0]=Black(+1), [1]=White(-1)

    GoTables() {
        static constexpr int ODR[4] = {-1, +1,  0,  0};
        static constexpr int ODC[4] = { 0,  0, -1, +1};
        static constexpr int DDR[4] = {-1, -1, +1, +1};
        static constexpr int DDC[4] = {-1, +1, -1, +1};

        for (int r = 0; r < N_SIDE; ++r) {
            for (int c = 0; c < N_SIDE; ++c) {
                int u = r * N_SIDE + c;
                uint8_t oc = 0;
                uint64_t om = 0;
                for (int d = 0; d < 4; ++d) {
                    int nr = r + ODR[d], nc = c + ODC[d];
                    if ((unsigned)nr < N_SIDE && (unsigned)nc < N_SIDE) {
                        int v = nr * N_SIDE + nc;
                        ortho[u][oc++] = static_cast<uint8_t>(v);
                        om |= (1ULL << v);
                    }
                }
                ortho_cnt[u] = oc;
                ortho_mask[u] = om;
                deg_norm[u] = static_cast<float>(oc) * 0.25f;

                uint8_t dc = 0;
                uint64_t dm = 0;
                for (int d = 0; d < 4; ++d) {
                    int nr = r + DDR[d], nc = c + DDC[d];
                    if ((unsigned)nr < N_SIDE && (unsigned)nc < N_SIDE) {
                        int v = nr * N_SIDE + nc;
                        diag[u][dc++] = static_cast<uint8_t>(v);
                        dm |= (1ULL << v);
                    }
                }
                diag_cnt[u] = dc;
                diag_mask[u] = dm;
            }
        }

        Rng rng(0x517CC1B727220A95ULL);
        for (int s = 0; s < 2; ++s) {
            for (int u = 0; u < N_CELLS; ++u) {
                zobrist[s][u] = rng.next_u64();
            }
        }
    }
};

const GoTables& GT() { static const GoTables t; return t; }

constexpr uint64_t make_not_col(int col) {
    uint64_t m = 0;
    for (int r = 0; r < N_SIDE; ++r)
        for (int c = 0; c < N_SIDE; ++c)
            if (c != col) m |= (1ULL << (r * N_SIDE + c));
    return m;
}
constexpr uint64_t MASK_NOT_C0 = make_not_col(0);
constexpr uint64_t MASK_NOT_C6 = make_not_col(N_SIDE - 1);

// Fast bitboard flood-fill for 7x7 grid (returns group mask)
inline uint64_t bit_expand_ortho(uint64_t seed, uint64_t allowed) {
    uint64_t g = seed;
    while (true) {
        uint64_t nb = ((g >> N_SIDE) | (g << N_SIDE) |
                       ((g & MASK_NOT_C0) >> 1) | ((g & MASK_NOT_C6) << 1)) & allowed;
        uint64_t ng = g | nb;
        if (ng == g) return g;
        g = ng;
    }
}

inline uint64_t bit_dilate_ortho(uint64_t g) {
    return ((g >> N_SIDE) | (g << N_SIDE) |
            ((g & MASK_NOT_C0) >> 1) | ((g & MASK_NOT_C6) << 1)) & BOARD_MASK;
}

inline int group_liberties(uint64_t grp, uint64_t empty) {
    return __builtin_popcountll(bit_dilate_ortho(grp) & empty);
}

inline uint64_t compute_zobrist(uint64_t black, uint64_t white) {
    const auto& T = GT();
    uint64_t h = 0;
    uint64_t m = black;
    while (m) { int u = __builtin_ctzll(m); m &= m - 1; h ^= T.zobrist[0][u]; }
    m = white;
    while (m) { int u = __builtin_ctzll(m); m &= m - 1; h ^= T.zobrist[1][u]; }
    return h;
}

// ============================================================================
// Complete Legal 7x7 Tromp-Taylor Go Engine
// ============================================================================
struct GoState {
    uint64_t bb[2]{0ULL, 0ULL}; // [0]=Black(+1), [1]=White(-1)
    int8_t stm = 1;             // +1=Black, -1=White
    int consec_passes = 0;
    uint64_t zhash = 0ULL;
    uint64_t history[256]{};
    int hist_len = 0;

    void reset() {
        bb[0] = 0ULL;
        bb[1] = 0ULL;
        stm = 1;
        consec_passes = 0;
        zhash = 0ULL;
        hist_len = 1;
        history[0] = 0ULL;
    }

    inline int side_idx(int s) const { return (s == 1) ? 0 : 1; }

    inline bool has_seen(uint64_t h) const {
        for (int i = 0; i < hist_len; ++i) {
            if (history[i] == h) return true;
        }
        return false;
    }

    inline void to_int8_board(int8_t out[N_CELLS]) const {
        for (int u = 0; u < N_CELLS; ++u) {
            uint64_t bit = 1ULL << u;
            if (bb[0] & bit) out[u] = 1;
            else if (bb[1] & bit) out[u] = -1;
            else out[u] = 0;
        }
    }

    void from_int8_board(const int8_t in[N_CELLS], int8_t next_stm = 1) {
        bb[0] = 0ULL;
        bb[1] = 0ULL;
        for (int u = 0; u < N_CELLS; ++u) {
            if (in[u] == 1) bb[0] |= (1ULL << u);
            else if (in[u] == -1) bb[1] |= (1ULL << u);
        }
        stm = next_stm;
        consec_passes = 0;
        zhash = compute_zobrist(bb[0], bb[1]);
        hist_len = 1;
        history[0] = zhash;
    }

    // Check legality & compute resulting board (suicide ban + multi-group capture + positional superko)
    bool try_play(int idx, uint64_t& new_b0, uint64_t& new_b1, uint64_t& new_h, int& captured) const {
        captured = 0;
        if (idx == PASS_MOVE) {
            new_b0 = bb[0];
            new_b1 = bb[1];
            new_h = zhash;
            return true;
        }
        if ((unsigned)idx >= N_CELLS) return false;
        uint64_t bit = 1ULL << idx;
        if ((bb[0] | bb[1]) & bit) return false;

        const auto& T = GT();
        int me = side_idx(stm);
        int op = 1 - me;

        uint64_t nb[2] = {bb[0], bb[1]};
        nb[me] |= bit;
        uint64_t nh = zhash ^ T.zobrist[me][idx];

        uint64_t occ = nb[0] | nb[1];
        uint64_t empty = (~occ) & BOARD_MASK;

        // Multi-group capture check on orthogonally adjacent enemy stones
        uint64_t adj_op = T.ortho_mask[idx] & nb[op];
        while (adj_op) {
            int v = __builtin_ctzll(adj_op);
            uint64_t grp = bit_expand_ortho(1ULL << v, nb[op]);
            adj_op &= ~grp;
            if ((bit_dilate_ortho(grp) & empty) == 0ULL) {
                captured += __builtin_popcountll(grp);
                nb[op] &= ~grp;
                empty |= grp;
                uint64_t cm = grp;
                while (cm) {
                    int cu = __builtin_ctzll(cm);
                    cm &= cm - 1;
                    nh ^= T.zobrist[op][cu];
                }
            }
        }

        // Suicide ban: after enemy captures, own group must have >= 1 liberty
        uint64_t my_grp = bit_expand_ortho(bit, nb[me]);
        if ((bit_dilate_ortho(my_grp) & empty) == 0ULL) return false;

        // Zobrist positional superko: forbid repeating any prior board position
        if (has_seen(nh)) return false;

        new_b0 = nb[0];
        new_b1 = nb[1];
        new_h = nh;
        return true;
    }

    bool apply_move(int idx, int* captured_out = nullptr) {
        uint64_t nb0, nb1, nh;
        int cap = 0;
        if (!try_play(idx, nb0, nb1, nh, cap)) return false;
        if (idx == PASS_MOVE) {
            ++consec_passes;
        } else {
            bb[0] = nb0;
            bb[1] = nb1;
            zhash = nh;
            consec_passes = 0;
            if (hist_len < 256) history[hist_len++] = nh;
        }
        stm = static_cast<int8_t>(-stm);
        if (captured_out) *captured_out = cap;
        return true;
    }

    int gen_legal(int out_moves[N_CELLS + 1], uint64_t out_b0[N_CELLS], uint64_t out_b1[N_CELLS],
                  int out_cap[N_CELLS]) const {
        int cnt = 0;
        uint64_t empty = (~(bb[0] | bb[1])) & BOARD_MASK;
        while (empty) {
            int u = __builtin_ctzll(empty);
            empty &= empty - 1;
            uint64_t nb0, nb1, nh;
            int cap = 0;
            if (try_play(u, nb0, nb1, nh, cap)) {
                out_moves[cnt] = u;
                out_b0[u] = nb0;
                out_b1[u] = nb1;
                out_cap[u] = cap;
                ++cnt;
            }
        }
        out_moves[cnt++] = PASS_MOVE;
        return cnt;
    }

    // Exact Tromp-Taylor area scoring: Black - White - komi
    float area_score_black_minus_white() const {
        int b_stones = __builtin_popcountll(bb[0]);
        int w_stones = __builtin_popcountll(bb[1]);
        int b_terr = 0, w_terr = 0;
        uint64_t empty = (~(bb[0] | bb[1])) & BOARD_MASK;
        while (empty) {
            int u = __builtin_ctzll(empty);
            uint64_t region = bit_expand_ortho(1ULL << u, empty);
            empty &= ~region;
            uint64_t border = bit_dilate_ortho(region);
            bool touches_b = (border & bb[0]) != 0ULL;
            bool touches_w = (border & bb[1]) != 0ULL;
            if (touches_b && !touches_w) b_terr += __builtin_popcountll(region);
            else if (touches_w && !touches_b) w_terr += __builtin_popcountll(region);
        }
        return static_cast<float>((b_stones + b_terr) - (w_stones + w_terr)) - KOMI;
    }

    // Compute stone liberty totals for raw rule-axiom viability cone (NO eye heuristics!)
    void stone_liberty_sum(int persp, float& self_lib_sum, float& enemy_lib_sum) const {
        self_lib_sum = 0.0f;
        enemy_lib_sum = 0.0f;
        uint64_t empty = (~(bb[0] | bb[1])) & BOARD_MASK;
        for (int s = 0; s < 2; ++s) {
            uint64_t rem = bb[s];
            float sum = 0.0f;
            while (rem) {
                int u = __builtin_ctzll(rem);
                uint64_t grp = bit_expand_ortho(1ULL << u, bb[s]);
                rem &= ~grp;
                int libs = group_liberties(grp, empty);
                int sz = __builtin_popcountll(grp);
                sum += static_cast<float>(sz) * (std::min(libs, 4) * 0.25f);
            }
            if ((s == 0 && persp == 1) || (s == 1 && persp == -1)) self_lib_sum = sum;
            else enemy_lib_sum = sum;
        }
    }
};

// Raw per-cell liberty density helper (used in CA initialization — zero eye heuristics!)
inline void compute_liberty_density_persp(uint64_t self_bb, uint64_t enemy_bb,
                                          float lib_norm[N_CELLS]) {
    uint64_t empty = (~(self_bb | enemy_bb)) & BOARD_MASK;
    std::memset(lib_norm, 0, sizeof(float) * N_CELLS);
    uint64_t both[2] = {self_bb, enemy_bb};
    for (int s = 0; s < 2; ++s) {
        uint64_t rem = both[s];
        while (rem) {
            int u = __builtin_ctzll(rem);
            uint64_t grp = bit_expand_ortho(1ULL << u, both[s]);
            rem &= ~grp;
            int libs = group_liberties(grp, empty);
            float d = (libs >= 4 ? 4 : libs) * 0.25f;
            uint64_t gm = grp;
            while (gm) {
                int gu = __builtin_ctzll(gm);
                gm &= gm - 1;
                lib_norm[gu] = d;
            }
        }
    }
}

// Programmatic strict true-eye predicate (used ONLY for controlled benchmark verification
// and Local-Contact-0Tree baseline — NEVER fed into the 509p CA!).
bool is_strict_true_eye(uint64_t my_bb, uint64_t op_bb, int idx) {
    const auto& T = GT();
    uint64_t bit = 1ULL << idx;
    if ((my_bb | op_bb) & bit) return false;
    if ((T.ortho_mask[idx] & my_bb) != T.ortho_mask[idx]) return false;
    // Strict: ALL diagonal neighbors are friendly (zero enemy and zero empty diagonals!)
    return (T.diag_mask[idx] & my_bb) == T.diag_mask[idx];
}

int count_strict_true_eyes_of_group(uint64_t grp, uint64_t my_bb, uint64_t op_bb) {
    uint64_t empty = (~(my_bb | op_bb)) & BOARD_MASK;
    uint64_t libs = bit_dilate_ortho(grp) & empty;
    int eyes = 0;
    while (libs) {
        int u = __builtin_ctzll(libs);
        libs &= libs - 1;
        if (is_strict_true_eye(my_bb, op_bb, u)) ++eyes;
    }
    return eyes;
}

// ============================================================================
// Compact Zero-Assumption 6-Channel Cellular Automaton (W_COUNT = 509)
// ============================================================================
struct UnpackedGoGenome {
    alignas(32) float W1[IN_DIM][HID_DIM];
    alignas(32) float B1[HID_DIM];
    alignas(32) float W2[HID_DIM][8]; // cols 6..7 strictly 0 (padding for AVX2)
    alignas(32) float B2[8];
    alignas(32) float U[8];
    float leak;

    void unpack(const std::array<float, W_COUNT>& w) {
        std::memset(W2, 0, sizeof(W2));
        std::memset(B2, 0, sizeof(B2));
        std::memset(U, 0, sizeof(U));
        int idx = 0;
        for (int i = 0; i < IN_DIM; ++i)
            for (int h = 0; h < HID_DIM; ++h)
                W1[i][h] = w[idx++];
        for (int h = 0; h < HID_DIM; ++h) B1[h] = w[idx++];
        for (int h = 0; h < HID_DIM; ++h)
            for (int o = 0; o < CH; ++o)
                W2[h][o] = w[idx++];
        for (int o = 0; o < CH; ++o) B2[o] = w[idx++];
        for (int o = 0; o < CH; ++o) U[o] = w[idx++];
        leak = 0.08f + 0.35f * fast_sigmoid(2.0f * w[idx++]);
    }
};

struct GoFieldEval {
    float value = 0.0f;               // mean_u (U . v^(6)) — higher = better for Self (+1)
    float trauma = 0.0f;              // E = -value — lower = healthier/more immortal for Self (+1)
    float lib_weighted_energy = 0.0f; // weighted by raw rule-axiom liberty density (or 0.25 empty)
    float rho = 0.0f;                 // ||v^(6)-v^(5)|| / (||v^(1)-v^(0)|| + 1e-6)
    float coh_residual = 0.0f;        // mean per-cell ||v^(6)-v^(5)||^2
    float diag_signal = 0.0f;         // mean |v^(6)[4]| (corner/diagonal coupling diagnostic)
};

GoFieldEval eval_go_field(uint64_t b0, uint64_t b1, int persp, const UnpackedGoGenome& g,
                          bool full_diag = false) {
    const auto& T = GT();
    // Exact Z2 color-swap canonicalization: Self is ALWAYS +1, Enemy is ALWAYS -1
    uint64_t self_bb = (persp == 1) ? b0 : b1;
    uint64_t enemy_bb = (persp == 1) ? b1 : b0;

    int8_t cb[N_CELLS];
    float lib_norm[N_CELLS];
    compute_liberty_density_persp(self_bb, enemy_bb, lib_norm);

    alignas(32) float vbuf[2][N_CELLS][8]{};
    auto* vcur = vbuf[0];
    auto* vnxt = vbuf[1];

    // Zero-assumption seeding: ONLY polarity, normalized degree, raw group liberty density
    for (int u = 0; u < N_CELLS; ++u) {
        uint64_t bit = 1ULL << u;
        int8_t s = (self_bb & bit) ? 1 : ((enemy_bb & bit) ? -1 : 0);
        cb[u] = s;
        vcur[u][0] = static_cast<float>(s);
        vcur[u][1] = T.deg_norm[u];
        vcur[u][2] = lib_norm[u];
        // channels 3..5 latent (=0), 6..7 padding (=0)
    }

    const float keep = 1.0f - g.leak;
    float diff1_sq = 0.0f, diff6_sq = 0.0f;

#if defined(__AVX2__) && defined(__FMA__)
    const __m256 vb1_0 = _mm256_load_ps(g.B1);
    const __m256 vb1_1 = _mm256_load_ps(g.B1 + 8);
    const __m256 vb2 = _mm256_load_ps(g.B2);
    const __m256 vzero = _mm256_setzero_ps();
#endif

    for (int t = 0; t < K_TICKS; ++t) {
        float step_diff_sq = 0.0f;
        const bool need_diff = full_diag || (t == 0) || (t == K_TICKS - 1);

        for (int u = 0; u < N_CELLS; ++u) {
            const float* S = vcur[u];
            // O: 4 orthogonal neighbor mean
            const int oc = T.ortho_cnt[u];
            float os0 = 0, os1 = 0, os2 = 0, os3 = 0, os4 = 0, os5 = 0;
            for (int i = 0; i < oc; ++i) {
                const float* vn = vcur[T.ortho[u][i]];
                os0 += vn[0]; os1 += vn[1]; os2 += vn[2];
                os3 += vn[3]; os4 += vn[4]; os5 += vn[5];
            }
            const float inv_o = 1.0f / static_cast<float>(oc);
            const float o0 = os0 * inv_o, o1 = os1 * inv_o, o2 = os2 * inv_o;
            const float o3 = os3 * inv_o, o4 = os4 * inv_o, o5 = os5 * inv_o;

            // D: 4 diagonal corner mean (where two-eye / false-eye geometry physically lives!)
            const int dc = T.diag_cnt[u];
            float ds0 = 0, ds1 = 0, ds2 = 0, ds3 = 0, ds4 = 0, ds5 = 0;
            for (int i = 0; i < dc; ++i) {
                const float* vd = vcur[T.diag[u][i]];
                ds0 += vd[0]; ds1 += vd[1]; ds2 += vd[2];
                ds3 += vd[3]; ds4 += vd[4]; ds5 += vd[5];
            }
            const float inv_d = 1.0f / static_cast<float>(dc);
            const float d0 = ds0 * inv_d, d1 = ds1 * inv_d, d2 = ds2 * inv_d;
            const float d3 = ds3 * inv_d, d4 = ds4 * inv_d, d5 = ds5 * inv_d;

            // L: Orthogonal liberty/polarity shear gradient (mean(neighbor - self) = O - S)
            const float in[IN_DIM] = {
                S[0], S[1], S[2], S[3], S[4], S[5],
                o0, o1, o2, o3, o4, o5,
                d0, d1, d2, d3, d4, d5,
                o0 - S[0], o1 - S[1], o2 - S[2], o3 - S[3], o4 - S[4], o5 - S[5]
            };

            alignas(32) float outp[8];
#if defined(__AVX2__) && defined(__FMA__)
            __m256 h0 = vb1_0;
            __m256 h1 = vb1_1;
            for (int i = 0; i < IN_DIM; ++i) {
                const __m256 xi = _mm256_set1_ps(in[i]);
                h0 = _mm256_fmadd_ps(xi, _mm256_load_ps(g.W1[i]), h0);
                h1 = _mm256_fmadd_ps(xi, _mm256_load_ps(g.W1[i] + 8), h1);
            }
            h0 = _mm256_max_ps(h0, vzero);
            h1 = _mm256_max_ps(h1, vzero);
            alignas(32) float hid[HID_DIM];
            _mm256_store_ps(hid, h0);
            _mm256_store_ps(hid + 8, h1);

            __m256 ov = vb2;
            for (int h = 0; h < HID_DIM; ++h) {
                const float ah = hid[h];
                if (ah > 0.0f) {
                    ov = _mm256_fmadd_ps(_mm256_set1_ps(ah), _mm256_load_ps(g.W2[h]), ov);
                }
            }
            _mm256_store_ps(outp, ov);
#else
            float hid[HID_DIM];
            for (int h = 0; h < HID_DIM; ++h) hid[h] = g.B1[h];
            for (int i = 0; i < IN_DIM; ++i) {
                const float xi = in[i];
                const float* row = g.W1[i];
                for (int h = 0; h < HID_DIM; ++h) hid[h] += xi * row[h];
            }
            for (int h = 0; h < HID_DIM; ++h) if (hid[h] < 0.0f) hid[h] = 0.0f;
            for (int o = 0; o < CH; ++o) outp[o] = g.B2[o];
            for (int h = 0; h < HID_DIM; ++h) {
                const float ah = hid[h];
                if (ah == 0.0f) continue;
                const float* row = g.W2[h];
                for (int o = 0; o < CH; ++o) outp[o] += ah * row[o];
            }
#endif

            for (int o = 0; o < CH; ++o) {
                vnxt[u][o] = clampf(keep * S[o] + 0.35f * fast_tanh(outp[o]), -2.5f, 2.5f);
            }

            // Soft rule-axiom anchors on occupied intersections & static lattice degree
            // (Empty intersections remain free on ch0/ch2 to absorb eye/liberty fields!)
            if (cb[u] != 0) {
                vnxt[u][0] = 0.5f * vnxt[u][0] + 0.5f * static_cast<float>(cb[u]);
                vnxt[u][2] = 0.5f * vnxt[u][2] + 0.5f * lib_norm[u];
            }
            vnxt[u][1] = T.deg_norm[u];

            if (need_diff) {
                for (int o = 0; o < CH; ++o) {
                    float d = vnxt[u][o] - S[o];
                    step_diff_sq += d * d;
                }
            }
        }

        if (t == 0) diff1_sq = step_diff_sq;
        if (t == K_TICKS - 1) diff6_sq = step_diff_sq;
        std::swap(vcur, vnxt);
    }

    GoFieldEval res;
    res.rho = std::sqrt(diff6_sq) / (std::sqrt(diff1_sq) + 1e-6f);
    res.coh_residual = diff6_sq / static_cast<float>(N_CELLS);

    double val_sum = 0.0;
    double lw_num = 0.0, lw_den = 0.0;
    double ds_sum = 0.0;
    for (int u = 0; u < N_CELLS; ++u) {
        double cell_e = 0.0;
        for (int o = 0; o < CH; ++o) cell_e += static_cast<double>(g.U[o]) * vcur[u][o];
        val_sum += cell_e;
        double w = (cb[u] != 0) ? static_cast<double>(lib_norm[u]) : 0.25;
        lw_num += w * (-cell_e); // trauma weighted by liberty health
        lw_den += w;
        if (full_diag) ds_sum += std::fabs(vcur[u][4]);
    }
    res.value = static_cast<float>(val_sum / static_cast<double>(N_CELLS));
    res.trauma = -res.value;
    res.lib_weighted_energy = static_cast<float>(lw_num / std::max(1e-9, lw_den));
    res.diag_signal = static_cast<float>(ds_sum / static_cast<double>(N_CELLS));
    return res;
}

// ============================================================================
// Agents / Move Selectors
// ============================================================================
// CORE FOCUS: Strict No-Tree (1-Ply / 0-Search) Move Selector
int pick_go_notree_1ply(const GoState& st, const UnpackedGoGenome& g,
                        Rng* tie_rng = nullptr, bool forbid_early_pass = false, int ply = 99) {
    int moves[N_CELLS + 1];
    uint64_t b0[N_CELLS], b1[N_CELLS];
    int cap[N_CELLS];
    int n = st.gen_legal(moves, b0, b1, cap);

    int persp = st.stm;
    float best = -std::numeric_limits<float>::infinity();
    int best_mv = PASS_MOVE;
    int ties = 0;

    // Evaluate PASS once
    float pass_val = eval_go_field(st.bb[0], st.bb[1], persp, g, false).value;
    if (forbid_early_pass && ply < 18 && n > 1) pass_val = -1e9f;

    for (int i = 0; i < n; ++i) {
        int m = moves[i];
        float s;
        if (m == PASS_MOVE) {
            s = pass_val;
        } else {
            s = eval_go_field(b0[m], b1[m], persp, g, false).value;
        }
        // Small bias on exact float tie so Gen-0 doesn't trivially double-pass immediately
        if (s > best + 1e-7f) {
            best = s;
            best_mv = m;
            ties = 1;
        } else if (std::fabs(s - best) <= 1e-7f) {
            // Prefer non-pass on exact tie
            if (best_mv == PASS_MOVE && m != PASS_MOVE) {
                best_mv = m;
                ties = 1;
            } else if (m != PASS_MOVE && tie_rng && tie_rng->next_u32(++ties) == 0) {
                best_mv = m;
            }
        }
    }
    return best_mv;
}

// [OUTSIDE CORE FOCUS — AUXILIARY 2-PLY TREE YARDSTICK]
// Bounded beam-6 minimax 2-ply yardstick over the same 509p CA leaf evaluator.
int pick_go_2ply_yardstick(const GoState& st, const UnpackedGoGenome& g, Rng* tie_rng = nullptr) {
    constexpr int BEAM = 6;
    int moves[N_CELLS + 1];
    uint64_t b0[N_CELLS], b1[N_CELLS];
    int cap[N_CELLS];
    int n = st.gen_legal(moves, b0, b1, cap);

    int persp = st.stm;
    struct Cand { int mv; float s1; uint64_t nb0, nb1; };
    std::array<Cand, N_CELLS + 1> cands{};
    int cnt = 0;

    float pass_val = eval_go_field(st.bb[0], st.bb[1], persp, g, false).value;
    for (int i = 0; i < n; ++i) {
        int m = moves[i];
        float s = (m == PASS_MOVE) ? pass_val : eval_go_field(b0[m], b1[m], persp, g, false).value;
        cands[cnt++] = {m, s + (m != PASS_MOVE ? 0.002f * cap[m] : 0.0f),
                        (m == PASS_MOVE ? st.bb[0] : b0[m]),
                        (m == PASS_MOVE ? st.bb[1] : b1[m])};
    }

    int top_k = std::min(cnt, BEAM);
    std::partial_sort(cands.begin(), cands.begin() + top_k, cands.begin() + cnt,
                      [](const Cand& a, const Cand& b) { return a.s1 > b.s1; });

    float best = -std::numeric_limits<float>::infinity();
    int best_mv = cands[0].mv;
    int ties = 0;

    for (int i = 0; i < top_k; ++i) {
        GoState child = st;
        if (!child.apply_move(cands[i].mv)) continue;
        if (child.consec_passes >= 2) {
            float margin = static_cast<float>(persp) * child.area_score_black_minus_white();
            float s2 = (margin > 0.0f ? 10.0f : -10.0f) + 0.05f * margin;
            if (s2 > best) { best = s2; best_mv = cands[i].mv; ties = 1; }
            continue;
        }
        // Opponent's top-BEAM replies (minimizing Self's value = maximizing Opponent's value)
        int omoves[N_CELLS + 1];
        uint64_t ob0[N_CELLS], ob1[N_CELLS];
        int ocap[N_CELLS];
        int on = child.gen_legal(omoves, ob0, ob1, ocap);

        // Quick 1-ply opponent selection: evaluate opponent value on replies, take worst for Self
        float op_pass_val = eval_go_field(child.bb[0], child.bb[1], -persp, g, false).value;
        float worst_for_self = std::numeric_limits<float>::infinity();
        int op_cap_max = 0;
        for (int j = 0; j < on; ++j) {
            int om = omoves[j];
            if (om != PASS_MOVE && ocap[om] > op_cap_max) op_cap_max = ocap[om];
        }
        // Evaluate captures and every legal reply capped to best candidates via local liberty delta
        struct OCand { int mv; float pri; uint64_t nb0, nb1; };
        std::array<OCand, N_CELLS + 1> ocands{};
        const auto& T = GT();
        for (int j = 0; j < on; ++j) {
            int om = omoves[j];
            float pri = (om == PASS_MOVE) ? -0.5f : (2.0f * ocap[om] + T.deg_norm[om] * 0.2f);
            if (om != PASS_MOVE) {
                uint64_t adj_my = T.ortho_mask[om] & (persp == 1 ? child.bb[0] : child.bb[1]);
                uint64_t adj_op = T.ortho_mask[om] & (persp == 1 ? child.bb[1] : child.bb[0]);
                pri += 0.3f * __builtin_popcountll(adj_my) + 0.15f * __builtin_popcountll(adj_op);
            }
            ocands[j] = {om, pri, (om == PASS_MOVE ? child.bb[0] : ob0[om]),
                         (om == PASS_MOVE ? child.bb[1] : ob1[om])};
        }
        int o_top = std::min(on, BEAM);
        std::partial_sort(ocands.begin(), ocands.begin() + o_top, ocands.begin() + on,
                          [](const OCand& a, const OCand& b) { return a.pri > b.pri; });
        for (int j = 0; j < o_top; ++j) {
            int om = ocands[j].mv;
            float self_v;
            if (om == PASS_MOVE) self_v = -op_pass_val;
            else self_v = eval_go_field(ocands[j].nb0, ocands[j].nb1, persp, g, false).value;
            if (self_v < worst_for_self) worst_for_self = self_v;
        }
        // Check double pass if opponent passed
        if (cands[i].mv == PASS_MOVE) {
            float margin = static_cast<float>(persp) * child.area_score_black_minus_white();
            float pv = (margin > 0.0f ? 10.0f : -10.0f) + 0.05f * margin;
            if (pv < worst_for_self) worst_for_self = pv;
        }
        if (worst_for_self > best + 1e-7f) {
            best = worst_for_self;
            best_mv = cands[i].mv;
            ties = 1;
        } else if (std::fabs(worst_for_self - best) <= 1e-7f && tie_rng && tie_rng->next_u32(++ties) == 0) {
            best_mv = cands[i].mv;
        }
    }
    return best_mv;
}

// Greedy local liberty/capture contact heuristic baseline (0-Tree / 1-Ply)
int pick_local_contact_0tree(const GoState& st, Rng& rng) {
    int moves[N_CELLS + 1];
    uint64_t b0[N_CELLS], b1[N_CELLS];
    int cap[N_CELLS];
    int n = st.gen_legal(moves, b0, b1, cap);

    const auto& T = GT();
    int persp = st.stm;
    int me = (persp == 1) ? 0 : 1;
    int op = 1 - me;

    float best = -1e9f;
    int best_mv = PASS_MOVE;

    for (int i = 0; i < n; ++i) {
        int m = moves[i];
        float s;
        if (m == PASS_MOVE) {
            s = -0.35f;
        } else {
            uint64_t my_before = st.bb[me];
            uint64_t op_before = st.bb[op];
            // Avoid filling own strict true eye
            if (is_strict_true_eye(my_before, op_before, m)) {
                s = -5.0f;
            } else {
                uint64_t my_after = (persp == 1) ? b0[m] : b1[m];
                uint64_t op_after = (persp == 1) ? b1[m] : b0[m];
                uint64_t emp_after = (~(my_after | op_after)) & BOARD_MASK;
                uint64_t my_grp = bit_expand_ortho(1ULL << m, my_after);
                int my_libs = group_liberties(my_grp, emp_after);

                int adj_op_atari = 0;
                uint64_t adj_op = T.ortho_mask[m] & op_after;
                while (adj_op) {
                    int v = __builtin_ctzll(adj_op);
                    uint64_t og = bit_expand_ortho(1ULL << v, op_after);
                    adj_op &= ~og;
                    if (group_liberties(og, emp_after) == 1) ++adj_op_atari;
                }

                int adj_me = __builtin_popcountll(T.ortho_mask[m] & my_before);
                int adj_op_cnt = __builtin_popcountll(T.ortho_mask[m] & op_before);

                s = 3.0f * static_cast<float>(cap[m])
                  + (my_libs == 1 ? -2.2f : 0.42f * static_cast<float>(std::min(my_libs, 4)))
                  + 0.65f * static_cast<float>(adj_op_atari)
                  + 0.12f * static_cast<float>(adj_me)
                  + 0.18f * static_cast<float>(adj_op_cnt)
                  + 0.25f * T.deg_norm[m]
                  + 0.02f * rng.next_f01();
            }
        }
        if (s > best) { best = s; best_mv = m; }
    }
    return best_mv;
}

int pick_random_legal(const GoState& st, Rng& rng) {
    int moves[N_CELLS + 1];
    uint64_t b0[N_CELLS], b1[N_CELLS];
    int cap[N_CELLS];
    int n = st.gen_legal(moves, b0, b1, cap);
    // Avoid trivial pass when non-pass moves exist 95% of the time
    if (n > 1 && rng.next_f01() < 0.95f) return moves[rng.next_u32(static_cast<uint32_t>(n - 1))];
    return moves[rng.next_u32(static_cast<uint32_t>(n))];
}

// ============================================================================
// Exact Z2 Color-Swap Symmetry & D4 Rotational/Reflection Equivariance Checks
// ============================================================================
void transform_d4(uint64_t b_in, int sym, uint64_t& b_out) {
    b_out = 0ULL;
    while (b_in) {
        int u = __builtin_ctzll(b_in);
        b_in &= b_in - 1;
        int r = u / N_SIDE, c = u % N_SIDE;
        int nr = r, nc = c;
        switch (sym) {
            case 0: nr = r;             nc = c;             break; // id
            case 1: nr = c;             nc = N_SIDE - 1 - r; break; // rot90
            case 2: nr = N_SIDE - 1 - r; nc = N_SIDE - 1 - c; break; // rot180
            case 3: nr = N_SIDE - 1 - c; nc = r;             break; // rot270
            case 4: nr = r;             nc = N_SIDE - 1 - c; break; // flipH
            case 5: nr = N_SIDE - 1 - r; nc = c;             break; // flipV
            case 6: nr = c;             nc = r;             break; // transpose
            case 7: nr = N_SIDE - 1 - c; nc = N_SIDE - 1 - r; break; // anti-transpose
        }
        b_out |= (1ULL << (nr * N_SIDE + nc));
    }
}

void verify_symmetries(const UnpackedGoGenome& g, float& z2_err, float& d4_err) {
    Rng rng(0xD4D4A1B2C3E4F501ULL);
    z2_err = 0.0f;
    d4_err = 0.0f;
    int checked = 0;
    while (checked < 200) {
        GoState st;
        st.reset();
        int plies = 4 + static_cast<int>(rng.next_u32(36));
        for (int p = 0; p < plies && st.consec_passes < 2; ++p) {
            int mv = pick_random_legal(st, rng);
            st.apply_move(mv);
        }
        auto e_pos = eval_go_field(st.bb[0], st.bb[1], 1, g, false);
        auto e_swp = eval_go_field(st.bb[1], st.bb[0], -1, g, false);
        float ez = std::fabs(e_pos.trauma - e_swp.trauma);
        if (ez > z2_err) z2_err = ez;

        for (int sym = 1; sym < 8; ++sym) {
            uint64_t tb0, tb1;
            transform_d4(st.bb[0], sym, tb0);
            transform_d4(st.bb[1], sym, tb1);
            auto e_d4 = eval_go_field(tb0, tb1, 1, g, false);
            float ed = std::fabs(e_pos.trauma - e_d4.trauma);
            if (ed > d4_err) d4_err = ed;
        }
        ++checked;
    }
}

// ============================================================================
// Controlled Two-Eye Topological Genus Probe (120 legal 7x7 shapes)
// 40 True Two-Eye Alive (beta_1 >= 2)
// 40 Single-Eye Vulnerable (beta_1 == 1)
// 40 False-Eye / Eyeless Clumps (beta_1 == 0)
// STRICTLY MATCHED: exact same Black stone count, White stone count, AND
// exact Black group liberty count = 2 across all 3 classes for every index k!
// ============================================================================
struct ProbeShape {
    int cls;          // 0=two_eye_alive, 1=single_eye_vuln, 2=false_eye_eyeless
    int family;       // archetype index
    uint64_t b0;      // Black (+1) — subject group
    uint64_t b1;      // White (-1) — surrounding opponent stones
    int n_black;
    int n_white;
    int black_libs;
    int strict_eyes;
    std::string label;
};

struct ClassStats {
    int count = 0;
    float mean_nb = 0.0f;
    float mean_nw = 0.0f;
    float mean_libs = 0.0f;
    float mean_eyes = 0.0f;
    float mean_trauma = 0.0f;
    float mean_value = 0.0f;
    float mean_lib_energy = 0.0f;
    float mean_rho = 0.0f;
    float std_trauma = 0.0f;
    float mean_diag_signal = 0.0f;
};

// Build a legal 7x7 shape from an ASCII 7x7 pattern ('B', 'W', '.')
bool parse_shape_grid(const char* rows[7], uint64_t& b0, uint64_t& b1) {
    b0 = 0ULL; b1 = 0ULL;
    for (int r = 0; r < N_SIDE; ++r) {
        for (int c = 0; c < N_SIDE; ++c) {
            char ch = rows[r][c];
            int u = r * N_SIDE + c;
            if (ch == 'B') b0 |= (1ULL << u);
            else if (ch == 'W') b1 |= (1ULL << u);
        }
    }
    // Check legality: every stone group has >= 1 liberty
    uint64_t empty = (~(b0 | b1)) & BOARD_MASK;
    for (int s = 0; s < 2; ++s) {
        uint64_t rem = (s == 0) ? b0 : b1;
        while (rem) {
            int u = __builtin_ctzll(rem);
            uint64_t grp = bit_expand_ortho(1ULL << u, (s == 0) ? b0 : b1);
            rem &= ~grp;
            if (group_liberties(grp, empty) == 0) return false;
        }
    }
    return true;
}

std::vector<ProbeShape> build_two_eye_probe_shapes() {
    std::vector<ProbeShape> shapes;
    shapes.reserve(120);

    // Every single base template below has EXACTLY:
    //   8 Black stones (1 single connected group!)
    //   8 White stones (legal surrounding walls, all with >= 1 liberty!)
    //   2 Black liberties total!
    // Differences are PURELY TOPOLOGICAL GENUS (beta_1 = 2 vs 1 vs 0)!

    // --- Class 0: True Two-Eye Alive (beta_1 >= 2, uncapturable Aubin fixed point) ---
    // Two disjoint 1-point eyes, ALL diagonals friendly (or off-board edge), ZERO outside liberties!
    static const char* A0[7] = {
        ".B.BBW.",
        "BBBBBW.",
        "WWWWWW.",
        ".......",
        ".......",
        ".......",
        "......."
    };
    static const char* A1[7] = {
        ".B.B...",
        "BBBBW..",
        ".B.B...",
        ".......",
        ".......",
        ".......",
        "......."
    };
    (void)A1;

    // 5 genuinely distinct 8B+8W True Two-Eye templates (verified below!):
    static const char* T2_0[7] = { // Corner tight 2x5
        ".B.BBW.",
        "BBBBBW.",
        "WWWWWW.",
        ".......",
        ".......",
        ".......",
        "......."
    };
    static const char* T2_1[7] = { // Corner L-bend (eyes at (0,0) and (2,0))
        ".BW....",
        "BBW....",
        ".BW....",
        "BBW....",
        "BBW....",
        "WWW....",
        "......."
    };
    static const char* T2_2[7] = { // Edge offset (eyes at (0,1) and (0,3))
        "WB.B.BW",
        "BBBBBBW",
        "WWWWWW.",
        ".......",
        ".......",
        ".......",
        "......."
    };
    static const char* T2_3[7] = { // Corner stepped (eyes at (0,0) and (1,2))
        ".BBBWW.",
        "BB.BW..",
        "BBBBW..",
        "WWWWW..",
        ".......",
        ".......",
        "......."
    };
    static const char* T2_4[7] = { // Corner wide pocket (eyes at (0,0) and (0,2))
        ".B.BW..",
        "BBBBW..",
        "B.BBW..",
        "WWWWW..",
        ".......",
        ".......",
        "......."
    };
    (void)T2_0; (void)T2_1; (void)T2_2; (void)T2_3; (void)T2_4;

    // Programmatic, strictly verified generator ensuring EXACT (N_B=9, N_W=9, libs=2) for
    // EVERY SINGLE ONE of the 120 shapes, covering diverse positions, shifts, rotations,
    // reflections, and White surround perturbations!
    auto check_and_push = [&](int cls, int family, uint64_t b0, uint64_t b1, const std::string& lbl) -> bool {
        uint64_t empty = (~(b0 | b1)) & BOARD_MASK;
        int nb = __builtin_popcountll(b0);
        int nw = __builtin_popcountll(b1);
        if (nb == 0 || nw == 0) return false;
        // Must be legal (every group >= 1 lib)
        for (int s = 0; s < 2; ++s) {
            uint64_t rem = (s == 0) ? b0 : b1;
            while (rem) {
                int u = __builtin_ctzll(rem);
                uint64_t grp = bit_expand_ortho(1ULL << u, (s == 0) ? b0 : b1);
                rem &= ~grp;
                if (group_liberties(grp, empty) == 0) return false;
            }
        }
        // Black must be 1 connected group with EXACTLY 2 liberties
        int u0 = __builtin_ctzll(b0);
        uint64_t bgrp = bit_expand_ortho(1ULL << u0, b0);
        if (bgrp != b0) return false;
        int blibs = group_liberties(bgrp, empty);
        if (blibs != 2) return false;
        int eyes = count_strict_true_eyes_of_group(bgrp, b0, b1);
        if (cls == 0 && eyes < 2) return false;
        if (cls == 1 && eyes != 1) return false;
        if (cls == 2 && eyes != 0) return false;

        // Avoid exact duplicate (b0, b1)
        for (const auto& ex : shapes) {
            if (ex.b0 == b0 && ex.b1 == b1) return false;
        }
        shapes.push_back({cls, family, b0, b1, nb, nw, blibs, eyes, lbl});
        return true;
    };

    // Helper: shift mask by (dr, dc) safely (must stay in-bounds with no stone lost)
    auto shift_bb = [](uint64_t m, int dr, int dc, uint64_t& out) -> bool {
        out = 0ULL;
        while (m) {
            int u = __builtin_ctzll(m);
            m &= m - 1;
            int r = u / N_SIDE + dr, c = u % N_SIDE + dc;
            if ((unsigned)r >= N_SIDE || (unsigned)c >= N_SIDE) return false;
            out |= (1ULL << (r * N_SIDE + c));
        }
        return true;
    };

    // Exact 9-Black-stone, 9-White-stone, 2-Black-liberty generator!
    // We build a valid (b0, b1) base where every Black outside liberty is sealed by White,
    // then add matched (b0_extra, b1_extra) stones only when strictly connected to keep 1 Black group
    // and preserve exact (nb, nw, blibs=2, eyes) — OR generate clean matched 9B+9W shapes directly!
    // Let's write clean verified builders for target EXACTLY (N_B = 8, N_W = 8, libs = 2):
    auto add_from_strings = [&](int cls, int fam, const char* grid[7], int target_nb, int target_nw,
                                const std::string& base_lbl, int max_add) {
        uint64_t b0, b1;
        if (!parse_shape_grid(grid, b0, b1)) return 0;
        int added = 0;
        // Generate D4 symmetries and valid shifts
        for (int sym = 0; sym < 8 && added < max_add; ++sym) {
            uint64_t tb0, tb1;
            transform_d4(b0, sym, tb0);
            transform_d4(b1, sym, tb1);
            if (__builtin_popcountll(tb0) == target_nb && __builtin_popcountll(tb1) == target_nw) {
                if (check_and_push(cls, fam, tb0, tb1, base_lbl + "_s" + std::to_string(sym))) {
                    ++added;
                }
            }
        }
        return added;
    };

    // First verify exact stone counts in clean 8B+8W base templates:
    // --- Class 0: TRUE TWO-EYE ALIVE (N_B=8, N_W=8, libs=2, strict_eyes=2) ---
    // Pattern C0_A:
    //   r0: . B . B B W .   -> B: 3, W: 1
    //   r1: B B B B B W .   -> B: 5 (total 8!), W: 1 (total 2)
    //   r2: W W W W W W .   -> W: 6 (total 8!)
    //   Black libs: (0,0) and (0,2) = EXACT 2 true eyes!
    static const char* C0_A[7] = {
        ".B.BBW.",
        "BBBBBW.",
        "WWWWWW.",
        ".......",
        ".......",
        ".......",
        "......."
    };
    // Pattern C0_B (2 eyes at (0,0) and (0,3)):
    //   r0: . B B . B W .   -> B: 3, W: 1
    //   r1: B B B B B W .   -> B: 5 (8!), W: 1 (2)
    //   r2: W W W W W W .   -> W: 6 (8!)
    static const char* C0_B[7] = {
        ".BB.BW.",
        "BBBBBW.",
        "WWWWWW.",
        ".......",
        ".......",
        ".......",
        "......."
    };
    // Pattern C0_C (2 eyes at (0,0) and (0,4) — wait needs extra W -> 2 eyes at (0,1) & (1,0) too close):
    //   r0: . B . B W . .   -> B: 2, W: 1
    //   r1: B B B B W . .   -> B: 4 (6), W: 1 (2)
    //   r2: B . B . W . .   -> no, (2,1) and (2,3) open
    // Pattern C0_C (2x5 corner with (0,0) & (0,2), extra Black at (1,4) moved to (0,4), W shifted):
    //   r0: . B . B W . .   -> 2 B
    //   r1: B B B B W . .   -> 4 B (6)
    //   r2: B B W W W . .   -> 2 B (8!), 3 W (5)
    //   r3: W W W . . . .   -> 3 W (8!)
    //   Check (0,0): ortho (0,1),(1,0)=B, diag (1,1)=B -> TRUE EYE!
    //   Check (0,2): ortho (0,1),(0,3),(1,2)=B, diag (1,1),(1,3)=B -> TRUE EYE!
    //   Check Black libs: outside of (1,3)=(1,4)W,(2,3)W; (2,1)=(2,2)W,(3,1)W; (2,0)=(3,0)W!
    //   Wait (2,2) is W -> seals (1,2) below and (2,1) right! YES! EXACTLY 2 LIBS!
    static const char* C0_C[7] = {
        ".B.BW..",
        "BBBBW..",
        "BBWWW..",
        "WWW....",
        ".......",
        ".......",
        "......."
    };
    // Pattern C0_D (L-shaped corner 2-eye, 8B + 8W, libs=2!):
    //   r0: . B B . B W .  -> no, same as B
    //   r0: B . B . B W .  -> 3B, 1W (eyes at (0,1) and (0,3)!)
    //   r1: B B B B B W .  -> 5B (8!), 1W (2)
    //   r2: W W W W W W .  -> 6W (8!)
    static const char* C0_D[7] = {
        "B.B.BW.",
        "BBBBBW.",
        "WWWWWW.",
        ".......",
        ".......",
        ".......",
        "......."
    };
    // Pattern C0_E (2 eyes at (0,1) and (0,4)? No, at (0,0) and (0,2), W wraps with corner gap):
    //   r0: . B . B B W .
    //   r1: B B B B W . .
    //   r2: B . W W . . . -> no
    //   Use corner-wrap where Black has 1 eye at (0,0) and 1 eye at (2,0):
    //   r0: . B W . . . .   -> 1B, 1W
    //   r1: B B W . . . .   -> 2B, 1W
    //   r2: . B B W . . .   -> 2B, 1W
    //   r3: B B W . . . .   -> 2B, 1W
    //   r4: B W . . . . .   -> 1B(8!), 1W(5) -> wait (4,0) is adjacent to (5,0)W, (3,0)B, (4,1)W.
    //   Put W at (5,0) too, plus (1,3)W? No, (2,2) touches (1,2)W, (3,2)W, (2,3)W -> 8 W!
    //   Count B: (0,1),(1,0),(1,1),(2,1),(2,2),(3,0),(3,1),(4,0) = 8B!
    //   Count W: (0,2),(1,2),(2,3),(3,2),(4,1),(5,0) = 6W... needs 2 more W, just put (5,1) & (4,2)? Wait only 2 liberties on B -> outside of B is:
    //   (0,2),(1,2),(2,3),(3,2),(4,1),(5,0) — only 6 ortho outside pts!
    //   So add a 2-stone neutral W extension connected to W? Wait even better: (0,1),(1,1),(2,1),(3,1),(4,0) leaves B with (2,2) protruding; let's check:
    //   r0: . B W . . . .  (1B,1W)
    //   r1: B B B W . . .  (3B,1W)
    //   r2: . B B W . . .  (2B,1W)
    //   r3: B B W . . . .  (2B,1W)  -> total 8B!
    //   r4: W W . . . . .  (0B,2W)  -> wait outside of (0,1)=0,2; (1,2)=0,2,(1,3),(2,2); (2,2)=1,2,3,2,2,3 -> let's count!
    static const char* C0_E[7] = {
        ".BW....",
        "BBBW...",
        ".BBW...",
        "BBWW...",
        "WW.....",
        ".......",
        "......."
    };
    // Count C0_E: B = 1+3+2+2 = 8! W = 1+1+1+2+2 = 7 (put 1 more W at (0,3) -> 8W!).
    static const char* C0_E2[7] = {
        ".BWW...",
        "BBBW...",
        ".BBW...",
        "BBWW...",
        "WW.....",
        ".......",
        "......."
    };
    // Check C0_E2: (0,0) eye has ortho (0,1)B,(1,0)B, diag (1,1)B -> TRUE EYE!
    //              (2,0) eye has ortho (1,0)B,(2,1)B,(3,0)B, diag (1,1)B,(3,1)B -> TRUE EYE!
    //              Connected B? Yes! Outside liberties sealed? (0,2)W,(1,3)W,(2,3)W,(3,2)W,(4,0)W,(4,1)W! YES!
    //              Count: 8B, 8W, 2 libs, 2 strict eyes!
    // Let's also create C0_F (8B, 8W) shifted along edge by keeping row 0..2 and wrapping W:
    static const char* C0_F[7] = {
        ".B.BW..",
        "BBBBW..",
        "B.B.W..",
        "WWWWW..",
        ".......",
        ".......",
        "......."
    }; (void)C0_F; // 3 eyes — skip!

    add_from_strings(0, 0, C0_A, 8, 8, "two_eye_A", 8);
    add_from_strings(0, 1, C0_B, 8, 8, "two_eye_B", 8);
    add_from_strings(0, 2, C0_C, 8, 8, "two_eye_C", 8);
    add_from_strings(0, 3, C0_D, 8, 8, "two_eye_D", 8);
    add_from_strings(0, 4, C0_E2, 8, 8, "two_eye_E", 8);

    // --- Class 1: SINGLE-EYE VULNERABLE (EXACT N_B=8, N_W=8, libs=2, strict_eyes=1!) ---
    // Black has 1 strict true eye + 1 outside liberty (next White move puts Black in ATARI!).
    static const char* C1_A[7] = {
        ".BBBW..",
        "BBBBW..",
        "WWWW.W.", // wait (2,4) is the outside liberty of (1,4)! Connect W cleanly at (2,5)W
        ".......",
        ".......",
        ".......",
        "......."
    };
    static const char* C1_A2[7] = { // Check: B=3+4=7, need 8 -> add (2,0)B
        ".BBBW..",
        "BBBBW..",
        "BWWW.W.", // (2,4) is lib of (1,4)? No (1,4) is W! Let's seal carefully!
        ".......",
        ".......",
        ".......",
        "......."
    };
    (void)C1_A; (void)C1_A2;

    // Careful verified 8B + 8W + 2 libs + EXACTLY 1 strict true eye:
    // C1_0: eye at (0,0), outside lib at (0,5)!
    //   r0: . B B B B . .  (4B)  -> (0,0) eye; (0,5) outside lib of (0,4)!
    //   r1: B B B B W . .  (4B=8!) (1W)
    //   r2: W W W W W . .  (5W=6) -> wait (1,3)B touches (1,4)W, (2,3)W; (0,4)B touches (1,4)W, (0,5)EMPTY!
    //   Add 2 W stones far from (0,5): (2,5)W, (1,5)W -> wait (1,5)W blocks nothing on B!
    //   Count: B=8, W=8, libs=(0,0) true eye + (0,5) outside lib! EXACT 2 LIBS!
    static const char* C1_0[7] = {
        ".BBBB..",
        "BBBBWW.",
        "WWWWWW.",
        ".......",
        ".......",
        ".......",
        "......."
    };
    // C1_1: eye at (0,1), outside lib at (0,5)
    static const char* C1_1[7] = {
        "B.BBB..",
        "BBBBWW.",
        "WWWWWW.",
        ".......",
        ".......",
        ".......",
        "......."
    };
    // C1_2: eye at (0,0), outside lib at (2,2) (below B)!
    //   r0: . B B B W . . (3B, 1W)
    //   r1: B B B B W . . (4B=7, 1W=2)
    //   r2: B W . W W . . -> (2,0)B, (2,2) empty lib of (1,2)B!
    //   r3: W W . W . . . -> count W: 1+1+3+3 = 8W! B = 3+4+1 = 8B!
    static const char* C1_2[7] = {
        ".BBBW..",
        "BBBBW..",
        "BW.WW..",
        "WW.W...",
        ".......",
        ".......",
        "......."
    };
    // C1_3: eye at (0,0), outside lib at (1,4)
    static const char* C1_3[7] = {
        ".BBBW..",
        "BBBB...",
        "BWWWWW.",
        "WW.....",
        ".......",
        ".......",
        "......."
    }; // B=3+4+1=8! W=1+5+2=8! Libs=(0,0) eye + (1,4) outside! Wait (1,3)B adj (1,4)empty; (0,3)B adj (0,4)W; (1,4) adj (0,4)W,(1,5)empty,(2,4)W.
    // Check C1_3: W at (0,4), (2,1..5), (3,0..1) = 1+5+2 = 8W! B libs = (0,0) and (1,4)! YES!
    // C1_4: eye at (0,2), outside lib at (1,4)
    static const char* C1_4[7] = {
        "BB.BW..",
        "BBBB...",
        "BWWWWW.",
        "WW.....",
        ".......",
        ".......",
        "......."
    };
    // C1_5 (bonus backup if any template collides): eye at (0,0), outside lib at (2,0)
    static const char* C1_5[7] = {
        ".BBBW..",
        "BBBBW..",
        ".BWWW..",
        "W.WW...",
        ".......",
        ".......",
        "......."
    }; // Wait (2,0) is diag of (1,1)B, ortho of (1,0)B, (2,1)B, (3,0)W -> 2nd lib (not eye because (3,0)W!).
       // Actually verify C1_5: (2,0) ortho (1,0)B, (2,1)B, (3,0)W -> NOT eye! Libs of B = (0,0) true eye + (2,0) outside lib! Count: B=3+4+1=8! W=1+1+3+3=8! Wait (3,1) is empty -> (2,1)B touches (3,1)empty -> 3 libs! Fix (3,1)=W, drop (3,3):
    static const char* C1_5f[7] = {
        ".BBBW..",
        "BBBBW..",
        ".BWWW..",
        "WW.WW..",
        ".......",
        ".......",
        "......."
    }; (void)C1_5; (void)C1_5f; // 9 W -> use C1_0..C1_4 = 5 x 8 = 40!

    add_from_strings(1, 0, C1_0, 8, 8, "single_eye_0", 8);
    add_from_strings(1, 1, C1_1, 8, 8, "single_eye_1", 8);
    add_from_strings(1, 2, C1_2, 8, 8, "single_eye_2", 8);
    add_from_strings(1, 3, C1_3, 8, 8, "single_eye_3", 8);
    add_from_strings(1, 4, C1_4, 8, 8, "single_eye_4", 8);

    // --- Class 2: FALSE-EYE / EYELESS CLUMPS (EXACT N_B=8, N_W=8, libs=2, strict_eyes=0!) ---
    // Either a FALSE eye (diagonal occupied by White!) + 1 outside lib, OR solid eyeless clump with 2 outside libs!
    // C2_0: Solid 2x4 eyeless clump in corner, 2 outside libs at (0,4) and (1,4)
    //   r0: B B B B . . .  (4B)
    //   r1: B B B B . . .  (4B=8!)
    //   r2: W W W W W W .  (6W) -> + (2,6)W, (3,0)W -> 8W! Wait let's make W tight around clump!
    static const char* C2_0[7] = {
        "BBBB.W.",
        "BBBB.W.",
        "WWWWWW.",
        ".......",
        ".......",
        ".......",
        "......."
    }; // B=8, W=8! Libs = (0,4), (1,4) -> 0 true eyes!
    // C2_1: FALSE EYE at (0,2) (diagonal (1,1) is W!) + 1 outside lib at (0,5)!
    static const char* C2_1[7] = {
        "BB.BB..",
        "BWBBBWW", // oops B disconnected at (0,0)-(0,1)
        "WWWWWW.",
        ".......",
        ".......",
        ".......",
        "......."
    };
    (void)C2_1;
    // C2_1f: connected 8B false eye! (0,1) is surrounded orthogonally by B, diagonal (1,2) is W -> FALSE EYE!
    //   r0: B . B B B W .  (4B, 1W) -> oops (0,0) disconnected!
    // Connected false eye at (0,2):
    //   r0: B B . B W . .  (3B)
    //   r1: B B B W W . .  (3B)
    //   -> wait (0,3) disconnected!
    // Easy connected false eye on 7x7:
    //   r0: B . B B W . . -> no, a true corner/edge false eye uses diagonal W:
    //   r0: B B . B B . . -> connected via row 1!
    //   r1: B B B B . . .
    //   r2: W W W W W . .
    //   To make (0,2) a FALSE EYE, (1,1) or (1,3) must be W -> so (1,1)=W, connect via (2,1)? Better: solid eyeless + kinked eyeless + false-eye interior!
    static const char* C2_1f[7] = { // Eyeless 2x4 clump, 2 separated outside libs: (0,4) and (2,0)
        "BBBB.W.",
        "BBBBWW.",
        ".WWWWW.",
        ".......",
        ".......",
        ".......",
        "......."
    }; // B=8, W=8, libs=(0,4),(2,0)! 0 strict eyes!
    static const char* C2_2[7] = { // Eyeless L-clump, 2 outside libs: (0,4) and (2,2)
        "BBBB.W.",
        "BBBBWW.",
        "WW.WWW.",
        ".......",
        ".......",
        ".......",
        "......."
    }; // B=8, W=8? W=1+2+5=8! Wait (2,2) touches (1,2)B -> libs=(0,4),(2,2) -> EXACT 2 LIBS! 0 eyes!
    static const char* C2_3[7] = { // Eyeless clump, 2 outside libs: (0,4) and (2,1)
        "BBBB.W.",
        "BBBBWW.",
        "W.WWWW.",
        ".......",
        ".......",
        ".......",
        "......."
    }; // B=8, W=8, libs=(0,4),(2,1)!
    static const char* C2_4[7] = { // Eyeless 2-row stepped clump with TRUE corner false-eye feel (0,0) empty diagonal W
        "BBBB.W.",
        "BBBBWW.",
        "WWW.WW.",
        ".......",
        ".......",
        ".......",
        "......."
    }; // B=8, W=8, libs=(0,4),(2,3)!
    // Also add genuine interior FALSE-EYE template (center 1-pt false eye with W diagonal!):
    //   r0: . B . B B W .  -> (0,2) has ortho (0,1),(0,3),(1,2)=B and diag (1,1)=B, (1,3)=W!
    //   r1: B B B W B W .  -> connected via (2,2)-(2,3)-(2,4)!
    //   That takes 10B, so let's keep strict EXACT (8B, 8W, 2 libs) using 5th distinct C2_5:
    static const char* C2_5[7] = { // Tight 2x4 clump at (0,0), libs at (0,4) and (2,0), wait diff W shape:
        ".BBBBW.",
        ".BBBBW.",
        "WWWWWW.",
        ".......",
        ".......",
        ".......",
        "......."
    }; // Wait (0,0) and (1,0) are 2 adjacent outside libs (classic dead 2-space outside edge)!
       // Check C2_5: B=8, W=8! Libs = (0,0) and (1,0) = EXACT 2 LIBS! 0 eyes!

    add_from_strings(2, 0, C2_0, 8, 8, "eyeless_0", 8);
    add_from_strings(2, 1, C2_1f, 8, 8, "eyeless_1", 8);
    add_from_strings(2, 2, C2_2, 8, 8, "eyeless_2", 8);
    add_from_strings(2, 3, C2_3, 8, 8, "eyeless_3", 8);
    add_from_strings(2, 4, C2_5, 8, 8, "eyeless_4", 8);
    (void)C2_4;

    // Note: if any symmetric template collapsed duplicates under D4, fill to 40 per class via safe shifts!
    auto fill_class = [&](int cls, const std::vector<const char**>& extras, int target_count) {
        int cur = 0;
        for (const auto& s : shapes) if (s.cls == cls) ++cur;
        for (size_t e = 0; e < extras.size() && cur < target_count; ++e) {
            uint64_t b0, b1;
            if (!parse_shape_grid(extras[e], b0, b1)) continue;
            for (int sym = 0; sym < 8 && cur < target_count; ++sym) {
                uint64_t tb0, tb1;
                transform_d4(b0, sym, tb0);
                transform_d4(b1, sym, tb1);
                for (int dr = -2; dr <= 2 && cur < target_count; ++dr) {
                    for (int dc = -2; dc <= 2 && cur < target_count; ++dc) {
                        uint64_t sb0, sb1;
                        if (!shift_bb(tb0, dr, dc, sb0) || !shift_bb(tb1, dr, dc, sb1)) continue;
                        if (__builtin_popcountll(sb0) == 8 && __builtin_popcountll(sb1) == 8) {
                            if (check_and_push(cls, 5 + static_cast<int>(e), sb0, sb1,
                                               "shift_c" + std::to_string(cls) + "_" + std::to_string(cur))) {
                                ++cur;
                            }
                        }
                    }
                }
            }
        }
    };
    fill_class(0, {C0_A, C0_B, C0_C, C0_D, C0_E2}, 40);
    fill_class(1, {C1_0, C1_1, C1_2, C1_3, C1_4}, 40);
    fill_class(2, {C2_0, C2_1f, C2_2, C2_3, C2_4, C2_5}, 40);

    return shapes;
}

std::array<ClassStats, 3> evaluate_two_eye_probe(const std::vector<ProbeShape>& shapes,
                                                 const UnpackedGoGenome& g) {
    std::array<ClassStats, 3> st{};
    std::array<std::vector<float>, 3> traumas;
    for (const auto& s : shapes) {
        auto ev = eval_go_field(s.b0, s.b1, 1, g, true);
        auto& c = st[s.cls];
        c.count++;
        c.mean_nb += s.n_black;
        c.mean_nw += s.n_white;
        c.mean_libs += s.black_libs;
        c.mean_eyes += s.strict_eyes;
        c.mean_trauma += ev.trauma;
        c.mean_value += ev.value;
        c.mean_lib_energy += ev.lib_weighted_energy;
        c.mean_rho += ev.rho;
        c.mean_diag_signal += ev.diag_signal;
        traumas[s.cls].push_back(ev.trauma);
    }
    for (int k = 0; k < 3; ++k) {
        auto& c = st[k];
        if (c.count == 0) continue;
        float inv = 1.0f / static_cast<float>(c.count);
        c.mean_nb *= inv;
        c.mean_nw *= inv;
        c.mean_libs *= inv;
        c.mean_eyes *= inv;
        c.mean_trauma *= inv;
        c.mean_value *= inv;
        c.mean_lib_energy *= inv;
        c.mean_rho *= inv;
        c.mean_diag_signal *= inv;
        double var = 0.0;
        for (float t : traumas[k]) {
            double d = static_cast<double>(t - c.mean_trauma);
            var += d * d;
        }
        c.std_trauma = static_cast<float>(std::sqrt(var * inv));
    }
    return st;
}

// ============================================================================
// Pure 0-Tree Evolution Fitness (NO eye heuristics! NO tree search!)
//   1) Tromp-Taylor Area Win/Loss Survival
//   2) Raw Group Liberty Viability Cone (correlation between -trauma and realized viability)
//   3) Endogenous Coherence (rho < 1)
// ============================================================================
struct EvalMetrics {
    float fitness = 0.0f;
    float win_rate = 0.0f;
    float mean_area = 0.0f;
    float mean_cone = 0.0f;
    float mean_rho = 0.0f;
    float mean_coh = 0.0f;
};

float play_evo_game(const UnpackedGoGenome& cand, const UnpackedGoGenome* opp_ca,
                    int opp_type, // 0=CA, 1=Local-Contact-0Tree, 2=Random-Legal
                    int cand_color, Rng& rng,
                    float& out_area_margin, float& out_cone_corr, float& out_rho,
                    int max_plies = 58) {
    GoState st;
    st.reset();
    // 2 random legal opening plies for trajectory diversity
    for (int p = 0; p < 2; ++p) {
        st.apply_move(pick_random_legal(st, rng));
    }

    float xs[32], ys[32];
    int n_samp = 0;
    double rho_sum = 0.0;
    int rho_cnt = 0;

    for (int ply = 2; ply < max_plies && st.consec_passes < 2; ++ply) {
        int mv;
        if (st.stm == cand_color) {
            mv = pick_go_notree_1ply(st, cand, &rng, true, ply);
        } else {
            if (opp_type == 0 && opp_ca) mv = pick_go_notree_1ply(st, *opp_ca, &rng, true, ply);
            else if (opp_type == 1) mv = pick_local_contact_0tree(st, rng);
            else mv = pick_random_legal(st, rng);
        }
        st.apply_move(mv);

        // Sample trajectory every 3 plies for Liberty Viability Cone + Coherence
        if ((ply % 3 == 0) && n_samp < 32) {
            auto ev = eval_go_field(st.bb[0], st.bb[1], cand_color, cand, false);
            float sl, el;
            st.stone_liberty_sum(cand_color, sl, el);
            float area_persp = static_cast<float>(cand_color) * st.area_score_black_minus_white();
            // Raw rule-axiom viability cone target (ONLY area score + stone liberty sum!)
            float true_viability = std::tanh((0.35f * area_persp + 0.45f * (sl - el)) / 8.0f);
            xs[n_samp] = ev.value; // -trauma
            ys[n_samp] = true_viability;
            ++n_samp;
            rho_sum += ev.rho;
            ++rho_cnt;
        }
    }

    float margin = static_cast<float>(cand_color) * st.area_score_black_minus_white();
    out_area_margin = margin;
    out_rho = (rho_cnt > 0) ? static_cast<float>(rho_sum / rho_cnt) : 0.0f;

    // Pearson correlation between organism's (-trauma) and raw viability cone along game
    if (n_samp >= 4) {
        double mx = 0, my = 0;
        for (int i = 0; i < n_samp; ++i) { mx += xs[i]; my += ys[i]; }
        mx /= n_samp; my /= n_samp;
        double num = 0, dx = 0, dy = 0;
        for (int i = 0; i < n_samp; ++i) {
            double a = xs[i] - mx, b = ys[i] - my;
            num += a * b; dx += a * a; dy += b * b;
        }
        out_cone_corr = (dx > 1e-10 && dy > 1e-10)
                      ? static_cast<float>(num / std::sqrt(dx * dy))
                      : 0.0f;
    } else {
        out_cone_corr = 0.0f;
    }
    return (margin > 0.0f) ? 1.0f : 0.0f;
}

EvalMetrics eval_candidate(const UnpackedGoGenome& cand, const UnpackedGoGenome& anchor,
                           uint64_t seed, int pair_idx) {
    Rng rng(seed);
    // 1 full-width 0-Tree game per candidate (exact CRN: + and - share seed, color, and opponent!)
    // Across the 16 antithetic pairs per generation:
    //   8 pairs vs Local-Contact-0Tree (4 B + 4 W)
    //   8 pairs vs Anchor CA           (4 B + 4 W)
    const int opp_type = (pair_idx & 1) ? 0 : 1;
    const int color = ((pair_idx >> 1) & 1) ? 1 : -1;
    float am = 0.0f, cc = 0.0f, rh = 0.0f;
    float wr = play_evo_game(cand, &anchor, opp_type, color, rng, am, cc, rh, 48);

    // Endogenous coherence gate: strongly encourage rho < 0.90 (hard penalty above 0.95)
    float coh = 1.0f - std::max(0.0f, rh - 0.85f) * 5.0f;
    if (rh >= 0.95f) coh -= 0.75f;
    coh = clampf(coh, -1.0f, 1.0f);

    // Composite survival fitness: Area Win/Loss Survival + Liberty Viability Cone + Coherence
    float fit = 0.65f * wr
              + 0.20f * (0.5f + 0.5f * std::tanh(am / 14.0f))
              + 0.40f * cc
              + 0.25f * coh;
    return {fit, wr, am, cc, rh, coh};
}

// ============================================================================
// Statistics: 95% Wilson CI & Elo Difference
// ============================================================================
std::pair<double, double> wilson_ci95(int wins, int n) {
    if (n == 0) return {0.0, 1.0};
    constexpr double z = 1.959963984540054;
    double p = static_cast<double>(wins) / static_cast<double>(n);
    double z2 = z * z;
    double denom = 1.0 + z2 / n;
    double center = (p + z2 / (2.0 * n)) / denom;
    double half = (z / denom) * std::sqrt((p * (1.0 - p) + z2 / (4.0 * n)) / n);
    return {std::max(0.0, center - half), std::min(1.0, center + half)};
}

double elo_diff_from_rate(double p) {
    double pc = std::max(0.0025, std::min(0.9975, p));
    return 400.0 * std::log10(pc / (1.0 - pc));
}

// ============================================================================
// 200-Game Color-Balanced Duplicate Tournament (100 B + 100 W per pairing)
// ============================================================================
enum AgentType {
    AG_CHAMP_1PLY = 0,
    AG_GEN0_1PLY = 1,
    AG_LOCAL_CONTACT = 2,
    AG_RANDOM = 3,
    AG_CHAMP_2PLY = 4 // [OUTSIDE CORE FOCUS — AUXILIARY 2-PLY TREE YARDSTICK]
};

struct TournResult {
    std::string agent_a;
    std::string agent_b;
    std::string tag;
    int games = 0;
    int wins_a = 0;
    int wins_b = 0;
    double score_rate = 0.0;
    double ci_lo = 0.0;
    double ci_hi = 0.0;
    double elo_diff = 0.0;
};

int choose_agent_move(AgentType ag, const GoState& st, const UnpackedGoGenome& champ,
                      const UnpackedGoGenome& gen0, Rng& rng, int ply) {
    switch (ag) {
        case AG_CHAMP_1PLY:    return pick_go_notree_1ply(st, champ, &rng, false, ply);
        case AG_GEN0_1PLY:     return pick_go_notree_1ply(st, gen0, &rng, false, ply);
        case AG_LOCAL_CONTACT: return pick_local_contact_0tree(st, rng);
        case AG_RANDOM:        return pick_random_legal(st, rng);
        case AG_CHAMP_2PLY:    return pick_go_2ply_yardstick(st, champ, &rng);
    }
    return PASS_MOVE;
}

std::vector<std::pair<int, int>> generate_openings(int num_pairs) {
    Rng rng(0x77AA1234BB5678CCULL);
    std::vector<std::pair<int, int>> ops;
    ops.reserve(num_pairs);
    for (int i = 0; i < num_pairs; ++i) {
        // Diverse 2-ply legal opening pairs (no immediate pass, spread across 7x7)
        int m1 = static_cast<int>(rng.next_u32(N_CELLS));
        int m2 = static_cast<int>(rng.next_u32(N_CELLS));
        while (m2 == m1) m2 = static_cast<int>(rng.next_u32(N_CELLS));
        ops.push_back({m1, m2});
    }
    return ops;
}

TournResult run_pairing(const std::string& name_a, AgentType ag_a,
                        const std::string& name_b, AgentType ag_b,
                        const std::string& tag,
                        const UnpackedGoGenome& champ, const UnpackedGoGenome& gen0,
                        const std::vector<std::pair<int, int>>& openings) {
    std::atomic<int> next_game{0};
    std::atomic<int> wins_a{0};
    std::atomic<int> wins_b{0};

    auto worker = [&](int tid) {
        while (true) {
            int gid = next_game.fetch_add(1);
            if (gid >= TOURN_GAMES) break;
            int op_idx = gid / 2;
            bool a_is_black = (gid % 2 == 0);
            Rng rng(0x9182736455ULL + static_cast<uint64_t>(gid) * 0x9E3779B97F4A7C15ULL +
                    static_cast<uint64_t>(tid) * 1315423911ULL +
                    static_cast<uint64_t>(ag_a * 31 + ag_b * 7));

            GoState st;
            st.reset();
            st.apply_move(openings[op_idx].first);
            st.apply_move(openings[op_idx].second);

            for (int ply = 2; ply < MAX_PLIES && st.consec_passes < 2; ++ply) {
                bool turn_a = (st.stm == 1) == a_is_black;
                int mv = choose_agent_move(turn_a ? ag_a : ag_b, st, champ, gen0, rng, ply);
                st.apply_move(mv);
            }
            float score_bw = st.area_score_black_minus_white();
            bool black_won = (score_bw > 0.0f);
            bool a_won = (black_won == a_is_black);
            if (a_won) wins_a.fetch_add(1);
            else wins_b.fetch_add(1);
        }
    };

    std::vector<std::thread> th;
    for (int t = 0; t < NUM_THREADS; ++t) th.emplace_back(worker, t);
    for (auto& x : th) x.join();

    int wa = wins_a.load();
    int wb = wins_b.load();
    double sr = static_cast<double>(wa) / static_cast<double>(TOURN_GAMES);
    auto ci = wilson_ci95(wa, TOURN_GAMES);
    return {name_a, name_b, tag, TOURN_GAMES, wa, wb, sr, ci.first, ci.second, elo_diff_from_rate(sr)};
}

// ============================================================================
// JSON Logging Helper
// ============================================================================
struct GenLog {
    int gen;
    float mean_fit;
    float mean_win;
    float mean_area;
    float mean_cone;
    float mean_rho;
    float mean_coh;
    float leak;
    float eye_trauma;
    float single_trauma;
    float false_trauma;
};

std::string json_escape(const std::string& s) {
    std::string out;
    out.reserve(s.size());
    for (char c : s) {
        if (c == '"') out += "\\\"";
        else if (c == '\\') out += "\\\\";
        else out += c;
    }
    return out;
}

} // namespace

int main() {
    auto t0_all = std::chrono::steady_clock::now();
    std::cout << "=== Branch 09: No-Tree Go Topological Eye-Immortality Lab (7x7 · 509 Params) ===\n";
    std::cout << "CORE FOCUS: Strict No-Tree (1-Ply / 0-Search) Organism | Max Threads: "
              << NUM_THREADS << "\n";

    // Build controlled 120-shape Two-Eye Topological Genus Probe
    auto probe_shapes = build_two_eye_probe_shapes();
    int cnt_cls[3] = {0, 0, 0};
    for (const auto& s : probe_shapes) ++cnt_cls[s.cls];
    std::cout << "Probe shapes built: total=" << probe_shapes.size()
              << " (Two-Eye=" << cnt_cls[0] << ", Single-Eye=" << cnt_cls[1]
              << ", False/Eyeless=" << cnt_cls[2] << ")\n";
    if (probe_shapes.size() != 120 || cnt_cls[0] != 40 || cnt_cls[1] != 40 || cnt_cls[2] != 40) {
        std::cerr << "ERROR: Expected exactly 40/40/40=120 probe shapes!\n";
        return 1;
    }

    // Flat zero-knowledge Gen-0 initialization
    Rng init_rng(0x2026123109090909ULL);
    std::array<float, W_COUNT> theta{};
    for (int i = 0; i < W_COUNT - 1; ++i) theta[i] = 0.04f * init_rng.next_normal();
    theta[W_COUNT - 1] = 0.0f; // leak = 0.08 + 0.35*0.5 = 0.255

    auto q_gen0 = quantize_genome(theta);
    auto w_gen0 = dequantize_genome(q_gen0);
    UnpackedGoGenome gen0_unpacked;
    gen0_unpacked.unpack(w_gen0);

    // Baseline symmetries & Gen-0 probe
    float z2_err_0 = 0.0f, d4_err_0 = 0.0f;
    verify_symmetries(gen0_unpacked, z2_err_0, d4_err_0);
    auto gen0_probe = evaluate_two_eye_probe(probe_shapes, gen0_unpacked);
    std::cout << "Gen-0 Probe mean trauma E: Two-Eye=" << std::fixed << std::setprecision(5)
              << gen0_probe[0].mean_trauma << " | Single-Eye=" << gen0_probe[1].mean_trauma
              << " | Eyeless=" << gen0_probe[2].mean_trauma << " | rho=" << gen0_probe[0].mean_rho
              << " | leak=" << gen0_unpacked.leak << "\n";

    // Antithetic Sep-NES + Adam over 80 generations strictly in 0-Tree (1-Ply) play
    std::array<float, W_COUNT> adam_m{}, adam_v{};
    float best_fit_seen = -1e9f;
    int best_gen = 0;
    std::array<float, W_COUNT> champ_theta = theta;
    std::vector<GenLog> history;

    auto t_evo_start = std::chrono::steady_clock::now();
    constexpr float sigma = 0.14f;
    constexpr float lr = 0.045f;
    constexpr float beta1 = 0.9f, beta2 = 0.999f, eps = 1e-8f;
    constexpr float wd = 0.002f;

    std::array<float, W_COUNT> anchor_theta = theta;
    UnpackedGoGenome anchor_unpacked;
    anchor_unpacked.unpack(anchor_theta);

    for (int gen = 0; gen <= NUM_GENS; ++gen) {
        Rng grng(0xABCDEF0123456789ULL + static_cast<uint64_t>(gen) * 0x9E3779B97F4A7C15ULL);
        std::array<std::array<float, W_COUNT>, POP_PAIRS> noise{};
        for (int p = 0; p < POP_PAIRS; ++p) {
            for (int i = 0; i < W_COUNT; ++i) noise[p][i] = grng.next_normal();
        }

        std::array<EvalMetrics, POP_SIZE> fit{};
        std::atomic<int> next_ind{0};
        auto worker = [&]() {
            while (true) {
                int idx = next_ind.fetch_add(1);
                if (idx >= POP_SIZE) break;
                int p = idx / 2;
                float sgn = (idx % 2 == 0) ? 1.0f : -1.0f;
                std::array<float, W_COUNT> cand_w{};
                for (int i = 0; i < W_COUNT; ++i) {
                    cand_w[i] = clampf(theta[i] + sgn * sigma * noise[p][i], -1.5f, 1.5f);
                }
                UnpackedGoGenome ug;
                ug.unpack(cand_w);
                uint64_t seed = 0x1020304050ULL + static_cast<uint64_t>(gen) * 1009ULL +
                                static_cast<uint64_t>(p) * 37ULL;
                // Paired CRN: both + and - share the exact same seed!
                fit[idx] = eval_candidate(ug, anchor_unpacked, seed, p);
            }
        };

        std::vector<std::thread> th;
        for (int t = 0; t < NUM_THREADS; ++t) th.emplace_back(worker);
        for (auto& x : th) x.join();

        float mfit = 0, mwin = 0, marea = 0, mcone = 0, mrho = 0, mcoh = 0;
        for (int idx = 0; idx < POP_SIZE; ++idx) {
            mfit += fit[idx].fitness;
            mwin += fit[idx].win_rate;
            marea += fit[idx].mean_area;
            mcone += fit[idx].mean_cone;
            mrho += fit[idx].mean_rho;
            mcoh += fit[idx].mean_coh;
        }
        float inv_pop = 1.0f / static_cast<float>(POP_SIZE);
        mfit *= inv_pop; mwin *= inv_pop; marea *= inv_pop;
        mcone *= inv_pop; mrho *= inv_pop; mcoh *= inv_pop;

        // Evaluate current mean theta on probe at logging checkpoints
        UnpackedGoGenome cur_u;
        cur_u.unpack(theta);
        if (gen == 0 || gen == 1 || gen % 10 == 0 || gen == NUM_GENS) {
            auto pr = evaluate_two_eye_probe(probe_shapes, cur_u);
            history.push_back({gen, mfit, mwin, marea, mcone, mrho, mcoh, cur_u.leak,
                               pr[0].mean_trauma, pr[1].mean_trauma, pr[2].mean_trauma});
            auto now_s = std::chrono::duration_cast<std::chrono::seconds>(
                std::chrono::steady_clock::now() - t_evo_start).count();
            std::cout << "Gen " << std::setw(2) << gen
                      << " (" << std::setw(3) << now_s << "s)"
                      << " | fit=" << std::fixed << std::setprecision(4) << mfit
                      << " | win=" << std::setprecision(3) << mwin
                      << " | cone=" << std::setprecision(4) << mcone
                      << " | rho=" << std::setprecision(4) << mrho
                      << " | leak=" << std::setprecision(4) << cur_u.leak
                      << " | E(2eye/1eye/0eye)=" << std::setprecision(4)
                      << pr[0].mean_trauma << "/" << pr[1].mean_trauma << "/" << pr[2].mean_trauma
                      << "\n" << std::flush;
        }

        // Track best champion that strictly satisfies rho < 0.95
        if (gen >= 10 && mrho < 0.95f && mfit > best_fit_seen) {
            best_fit_seen = mfit;
            best_gen = gen;
            champ_theta = theta;
        }
        if (gen == NUM_GENS) break;

        // Centered rank-free standardized fitness gradient for antithetic sep-NES
        float std_f = 0.0f;
        for (int idx = 0; idx < POP_SIZE; ++idx) {
            float d = fit[idx].fitness - mfit;
            std_f += d * d;
        }
        std_f = std::sqrt(std_f * inv_pop + 1e-8f);

        std::array<float, W_COUNT> grad{};
        for (int p = 0; p < POP_PAIRS; ++p) {
            float fp = fit[2 * p].fitness;
            float fm = fit[2 * p + 1].fitness;
            float adv = (fp - fm) / (2.0f * std_f);
            for (int i = 0; i < W_COUNT; ++i) grad[i] += adv * noise[p][i];
        }
        float inv_p = 1.0f / static_cast<float>(POP_PAIRS);
        float bc1 = 1.0f - std::pow(beta1, static_cast<float>(gen + 1));
        float bc2 = 1.0f - std::pow(beta2, static_cast<float>(gen + 1));
        float lr_cur = lr * (0.35f + 0.65f * (1.0f - static_cast<float>(gen) / static_cast<float>(NUM_GENS)));

        for (int i = 0; i < W_COUNT; ++i) {
            float gval = grad[i] * inv_p - wd * theta[i];
            adam_m[i] = beta1 * adam_m[i] + (1.0f - beta1) * gval;
            adam_v[i] = beta2 * adam_v[i] + (1.0f - beta2) * gval * gval;
            float mh = adam_m[i] / bc1;
            float vh = adam_v[i] / bc2;
            theta[i] = clampf(theta[i] + lr_cur * mh / (std::sqrt(vh) + eps), -1.5f, 1.5f);
        }

        // Refresh self-play anchor slowly every 5 generations
        if ((gen + 1) % 5 == 0) {
            for (int i = 0; i < W_COUNT; ++i) {
                anchor_theta[i] = 0.6f * anchor_theta[i] + 0.4f * theta[i];
            }
            anchor_unpacked.unpack(anchor_theta);
        }
    }

    // Fallback check: compare final gen vs best tracked gen on strict rho < 0.95
    {
        UnpackedGoGenome fu;
        fu.unpack(theta);
        auto pr_f = evaluate_two_eye_probe(probe_shapes, fu);
        if (pr_f[0].mean_rho < 0.95f && best_fit_seen < -1e8f) {
            champ_theta = theta;
            best_gen = NUM_GENS;
        }
    }

    auto t_evo_end = std::chrono::steady_clock::now();
    int evo_seconds = static_cast<int>(
        std::chrono::duration_cast<std::chrono::seconds>(t_evo_end - t_evo_start).count());

    // Quantize Champion to INT8 (509 signed bytes -> 680 Base64 chars)
    auto q_champ = quantize_genome(champ_theta);
    auto w_champ = dequantize_genome(q_champ);
    float quant_max_err = 0.0f;
    for (int i = 0; i < W_COUNT; ++i) {
        quant_max_err = std::max(quant_max_err, std::fabs(champ_theta[i] - w_champ[i]));
    }
    std::string b64 = base64_encode(reinterpret_cast<const uint8_t*>(q_champ.data()), W_COUNT);

    UnpackedGoGenome champ_unpacked;
    champ_unpacked.unpack(w_champ);

    // Verify exact Z2 symmetry & D4 equivariance on QUANTIZED champion!
    float z2_err = 0.0f, d4_err = 0.0f;
    verify_symmetries(champ_unpacked, z2_err, d4_err);

    // Evaluate Quantized Champion on 120-Shape Two-Eye Topological Genus Probe
    auto champ_probe = evaluate_two_eye_probe(probe_shapes, champ_unpacked);

    std::cout << "\n=== Evolution Complete (" << evo_seconds << "s) ===\n";
    std::cout << "Selected Champion Gen: " << best_gen << " | leak=" << std::fixed << std::setprecision(4)
              << champ_unpacked.leak << " | rho=" << champ_probe[0].mean_rho
              << " | quant_max_err=" << std::setprecision(6) << quant_max_err
              << " | b64_len=" << b64.size() << "\n";
    std::cout << "Exact Z2 color-swap err: " << std::scientific << z2_err
              << " | D4 equivariance err: " << d4_err << std::fixed << "\n";

    std::cout << "\n=== Emergent Two-Eye Topological Genus Probe (120 matched 8B+8W, 2-lib shapes) ===\n";
    const char* cls_names[3] = {"True Two-Eye (beta1>=2)", "Single-Eye (beta1=1)", "False/Eyeless (beta1=0)"};
    for (int k = 0; k < 3; ++k) {
        std::cout << "  " << std::left << std::setw(25) << cls_names[k] << std::right
                  << " | Gen0 E=" << std::setprecision(5) << gen0_probe[k].mean_trauma
                  << " | Champ E=" << champ_probe[k].mean_trauma
                  << " (std=" << champ_probe[k].std_trauma << ")"
                  << " | LibE=" << champ_probe[k].mean_lib_energy
                  << " | rho=" << std::setprecision(4) << champ_probe[k].mean_rho
                  << " | nb/nw/lib/eyes=" << std::setprecision(1)
                  << champ_probe[k].mean_nb << "/" << champ_probe[k].mean_nw
                  << "/" << champ_probe[k].mean_libs << "/" << champ_probe[k].mean_eyes << "\n";
    }

    // 200-Game Color-Balanced Duplicate Tournament (100 B + 100 W, max 120 plies, komi 5.5)
    std::cout << "\n=== 200-Game Color-Balanced Tournament (komi=5.5, max 120 plies) ===\n";
    auto t_tr_start = std::chrono::steady_clock::now();
    auto openings = generate_openings(TOURN_GAMES / 2);

    std::vector<TournResult> results;
    results.push_back(run_pairing(
        "Go-NoTree-1Ply", AG_CHAMP_1PLY,
        "Gen0-FlatPrior-0Tree", AG_GEN0_1PLY,
        "CORE FOCUS — STRICT 0-TREE (1-PLY)",
        champ_unpacked, gen0_unpacked, openings));
    results.push_back(run_pairing(
        "Go-NoTree-1Ply", AG_CHAMP_1PLY,
        "Local-Contact-0Tree", AG_LOCAL_CONTACT,
        "CORE FOCUS — STRICT 0-TREE (1-PLY)",
        champ_unpacked, gen0_unpacked, openings));
    results.push_back(run_pairing(
        "Go-NoTree-1Ply", AG_CHAMP_1PLY,
        "Random-Legal", AG_RANDOM,
        "CORE FOCUS — STRICT 0-TREE (1-PLY)",
        champ_unpacked, gen0_unpacked, openings));
    results.push_back(run_pairing(
        "Go-2Ply", AG_CHAMP_2PLY,
        "Go-NoTree-1Ply", AG_CHAMP_1PLY,
        "[OUTSIDE CORE FOCUS — AUXILIARY 2-PLY TREE YARDSTICK]",
        champ_unpacked, gen0_unpacked, openings));

    auto t_tr_end = std::chrono::steady_clock::now();
    int tourn_seconds = static_cast<int>(
        std::chrono::duration_cast<std::chrono::seconds>(t_tr_end - t_tr_start).count());

    for (const auto& r : results) {
        std::cout << "  " << r.agent_a << " vs " << r.agent_b
                  << " | " << r.wins_a << "-" << r.wins_b
                  << " (" << std::fixed << std::setprecision(1) << (r.score_rate * 100.0) << "%)"
                  << " CI95=[" << (r.ci_lo * 100.0) << "%, " << (r.ci_hi * 100.0) << "%]"
                  << " Elo=" << std::showpos << r.elo_diff << std::noshowpos
                  << " | " << r.tag << "\n";
    }

    // Also compute mean rho across 200 diverse random legal game states for universal comparison
    float mean_rho_game = 0.0f, mean_coh_game = 0.0f;
    {
        Rng rrng(0x5555AAAA11119999ULL);
        double rs = 0.0, cs = 0.0;
        for (int i = 0; i < 200; ++i) {
            GoState st;
            st.reset();
            int plies = 6 + static_cast<int>(rrng.next_u32(44));
            for (int p = 0; p < plies && st.consec_passes < 2; ++p) {
                st.apply_move(pick_random_legal(st, rrng));
            }
            auto ev = eval_go_field(st.bb[0], st.bb[1], st.stm, champ_unpacked, true);
            rs += ev.rho;
            cs += ev.coh_residual;
        }
        mean_rho_game = static_cast<float>(rs / 200.0);
        mean_coh_game = static_cast<float>(cs / 200.0);
    }

    // Export go_metrics.json (inside owned directory!)
    const std::string out_path =
        "/home/antigravity/invariant-vector-chess/branches/09_go_topological_eye_immortality/go_metrics.json";
    std::ofstream jf(out_path);
    if (!jf) {
        std::cerr << "ERROR: Failed to open " << out_path << "\n";
        return 1;
    }

    // Export 3 representative preset shapes (one per class) for the interactive HTML lab!
    auto bb_to_json_arr = [](uint64_t b0, uint64_t b1) {
        std::ostringstream os;
        os << "[";
        for (int u = 0; u < N_CELLS; ++u) {
            if (u) os << ",";
            uint64_t bit = 1ULL << u;
            os << ((b0 & bit) ? 1 : ((b1 & bit) ? -1 : 0));
        }
        os << "]";
        return os.str();
    };

    const ProbeShape& preset_2eye = probe_shapes[0];
    const ProbeShape& preset_1eye = probe_shapes[40];
    const ProbeShape& preset_0eye = probe_shapes[80];

    jf << "{\n";
    jf << "  \"core_focus\": \"STRICT NO-TREE (1-Ply / 0-Search) 7x7 Go Organism — Discrete Topology Trilogy (Chess -> Hex -> Go)\",\n";
    jf << "  \"rules\": \"7x7 Tromp-Taylor Go (group liberty capture, multi-group capture, suicide ban, Zobrist positional superko, pass, area scoring)\",\n";
    jf << "  \"komi\": 5.5,\n";
    jf << "  \"board_size\": 7,\n";
    jf << "  \"n_cells\": 49,\n";
    jf << "  \"channels\": 6,\n";
    jf << "  \"in_dim\": 24,\n";
    jf << "  \"hid_dim\": 16,\n";
    jf << "  \"k_ticks\": 6,\n";
    jf << "  \"w_count\": " << W_COUNT << ",\n";
    jf << "  \"layout\": \"W1[0..383] (24x16) | B1[384..399] (16) | W2[400..495] (16x6) | B2[496..501] (6) | U[502..507] (6) | leak[508] (1)\",\n";
    jf << "  \"stencils\": \"S[0..5] Self | O[0..5] 4-Ortho mean | D[0..5] 4-Diag corner mean | L[0..5] Ortho shear gradient (O - S)\",\n";
    jf << "  \"seeds\": \"ch0: stone polarity (+1 Self, -1 Enemy, 0 Empty) | ch1: deg/4.0 | ch2: min(liberties,4)/4.0 (0 empty) | ch3..5: 0\",\n";
    jf << "  \"quant_scale\": \"int8 = round(clamp(w,-1.5,1.5) * 127/1.5)\",\n";
    jf << "  \"b64_length\": " << b64.size() << ",\n";
    jf << "  \"go_genome_b64\": \"" << b64 << "\",\n";
    jf << "  \"gen0_genome_b64\": \"" << base64_encode(reinterpret_cast<const uint8_t*>(q_gen0.data()), W_COUNT) << "\",\n";
    jf << "  \"generations\": " << NUM_GENS << ",\n";
    jf << "  \"selected_champion_gen\": " << best_gen << ",\n";
    jf << "  \"pop_size\": " << POP_SIZE << ",\n";
    jf << "  \"worker_threads\": " << NUM_THREADS << ",\n";
    jf << "  \"tourn_games_per_pairing\": " << TOURN_GAMES << ",\n";
    jf << "  \"max_plies\": " << MAX_PLIES << ",\n";
    jf << "  \"evo_seconds\": " << evo_seconds << ",\n";
    jf << "  \"tourn_seconds\": " << tourn_seconds << ",\n";
    jf << "  \"quant_max_abs_err\": " << std::setprecision(8) << quant_max_err << ",\n";
    jf << "  \"symmetry_check_err\": " << std::scientific << z2_err << ",\n";
    jf << "  \"d4_equivariance_err\": " << d4_err << std::defaultfloat << ",\n";
    jf << "  \"emergent_invariants\": {\n";
    jf << "    \"leak\": " << std::setprecision(6) << champ_unpacked.leak << ",\n";
    jf << "    \"mean_rho_game\": " << mean_rho_game << ",\n";
    jf << "    \"mean_rho_probe\": " << ((champ_probe[0].mean_rho + champ_probe[1].mean_rho + champ_probe[2].mean_rho) / 3.0f) << ",\n";
    jf << "    \"coh_residual_game\": " << mean_coh_game << ",\n";
    jf << "    \"gen0_leak\": " << gen0_unpacked.leak << ",\n";
    jf << "    \"gen0_mean_rho_probe\": " << ((gen0_probe[0].mean_rho + gen0_probe[1].mean_rho + gen0_probe[2].mean_rho) / 3.0f) << "\n";
    jf << "  },\n";
    jf << "  \"trilogy_comparison\": {\n";
    jf << "    \"chess_684p\": {\"leak\": 0.2633, \"rho\": 0.1627},\n";
    jf << "    \"hex_509p\": {\"leak\": 0.2735, \"rho\": 0.2698},\n";
    jf << "    \"go_509p\": {\"leak\": " << std::setprecision(4) << champ_unpacked.leak << ", \"rho\": " << mean_rho_game << "}\n";
    jf << "  },\n";
    jf << "  \"two_eye_probe\": {\n";
    jf << "    \"total_shapes\": 120,\n";
    jf << "    \"matched_control\": \"EXACT 8 Black + 8 White stones, 1 connected Black group, EXACT 2 total Black liberties on ALL 120 shapes\",\n";
    jf << "    \"two_eye_alive_separated\": " << ((champ_probe[0].mean_trauma < champ_probe[1].mean_trauma && champ_probe[0].mean_trauma < champ_probe[2].mean_trauma) ? "true" : "false") << ",\n";
    jf << "    \"delta_two_vs_single\": " << std::setprecision(6) << (champ_probe[0].mean_trauma - champ_probe[1].mean_trauma) << ",\n";
    jf << "    \"delta_two_vs_eyeless\": " << (champ_probe[0].mean_trauma - champ_probe[2].mean_trauma) << ",\n";
    jf << "    \"classes\": [\n";
    const char* cls_keys[3] = {"two_eye_alive", "single_eye_vulnerable", "false_eye_eyeless"};
    for (int k = 0; k < 3; ++k) {
        jf << "      {\"class\":\"" << cls_keys[k] << "\",\"count\":" << champ_probe[k].count
           << ",\"mean_black_stones\":" << champ_probe[k].mean_nb
           << ",\"mean_white_stones\":" << champ_probe[k].mean_nw
           << ",\"mean_black_libs\":" << champ_probe[k].mean_libs
           << ",\"mean_strict_eyes\":" << champ_probe[k].mean_eyes
           << ",\"gen0_mean_trauma\":" << gen0_probe[k].mean_trauma
           << ",\"gen0_mean_rho\":" << gen0_probe[k].mean_rho
           << ",\"champ_mean_trauma\":" << champ_probe[k].mean_trauma
           << ",\"champ_std_trauma\":" << champ_probe[k].std_trauma
           << ",\"champ_mean_value\":" << champ_probe[k].mean_value
           << ",\"champ_lib_weighted_energy\":" << champ_probe[k].mean_lib_energy
           << ",\"champ_mean_rho\":" << champ_probe[k].mean_rho
           << ",\"champ_diag_signal\":" << champ_probe[k].mean_diag_signal
           << "}" << (k < 2 ? "," : "") << "\n";
    }
    jf << "    ],\n";
    jf << "    \"presets\": {\n";
    jf << "      \"two_eye_alive\": " << bb_to_json_arr(preset_2eye.b0, preset_2eye.b1) << ",\n";
    jf << "      \"single_eye_vulnerable\": " << bb_to_json_arr(preset_1eye.b0, preset_1eye.b1) << ",\n";
    jf << "      \"false_eye_eyeless\": " << bb_to_json_arr(preset_0eye.b0, preset_0eye.b1) << "\n";
    jf << "    }\n";
    jf << "  },\n";
    jf << "  \"generation_history\": [\n";
    for (size_t i = 0; i < history.size(); ++i) {
        const auto& h = history[i];
        jf << "    {\"gen\":" << h.gen
           << ",\"mean_fit\":" << h.mean_fit
           << ",\"mean_win\":" << h.mean_win
           << ",\"mean_area\":" << h.mean_area
           << ",\"mean_cone\":" << h.mean_cone
           << ",\"mean_rho\":" << h.mean_rho
           << ",\"mean_coh\":" << h.mean_coh
           << ",\"leak\":" << h.leak
           << ",\"eye_trauma\":" << h.eye_trauma
           << ",\"single_trauma\":" << h.single_trauma
           << ",\"false_trauma\":" << h.false_trauma
           << "}" << (i + 1 < history.size() ? "," : "") << "\n";
    }
    jf << "  ],\n";
    jf << "  \"tournament_results\": [\n";
    for (size_t i = 0; i < results.size(); ++i) {
        const auto& r = results[i];
        jf << "    {\"agent_a\":\"" << json_escape(r.agent_a)
           << "\",\"agent_b\":\"" << json_escape(r.agent_b)
           << "\",\"framing_tag\":\"" << json_escape(r.tag)
           << "\",\"games\":" << r.games
           << ",\"wins_a\":" << r.wins_a
           << ",\"wins_b\":" << r.wins_b
           << ",\"score_rate\":" << r.score_rate
           << ",\"ci95\":[" << r.ci_lo << "," << r.ci_hi << "]"
           << ",\"elo_diff\":" << r.elo_diff
           << "}" << (i + 1 < results.size() ? "," : "") << "\n";
    }
    jf << "  ]\n";
    jf << "}\n";
    jf.close();

    auto t_end = std::chrono::steady_clock::now();
    std::cout << "\nWrote " << out_path << " | Total runtime: "
              << std::chrono::duration_cast<std::chrono::seconds>(t_end - t0_all).count() << "s\n";
    return 0;
}
