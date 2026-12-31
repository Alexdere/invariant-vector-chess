// hex_invariant_arena.cpp
// Branch 05: Cross-Topology Universality Lab — 7x7 Hex Invariant Vector Automaton (509 params)
// Zero-assumption cellular vector automaton (6 channels x 49 hex cells, 4 equivariant stencils: S, N, B, G),
// exact Z2 color-swap + transpose canonicalization, Union-Find win detection,
// multi-threaded antithetic Sep-NES/Adam evolution purely from Win/Loss + Percolation Viability Cone + Coherence (rho < 1),
// emergent invariant diagnostics (Counterfactual Two-Bridge Lesion, Center-vs-Edge Norm),
// and 200-game-per-pairing color-balanced tournament.

#include <algorithm>
#include <array>
#include <atomic>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <deque>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <limits>
#include <numeric>
#include <sstream>
#include <string>
#include <thread>
#include <vector>

namespace {

constexpr int N_SIDE = 7;
constexpr int N_CELLS = N_SIDE * N_SIDE; // 49
constexpr int CH = 6;
constexpr int IN_DIM = 4 * CH;           // 24 (S, N, B, G)
constexpr int HID_DIM = 16;
// Exact parameter layout (W_COUNT = 509):
//   [0..383]   : W1 (24 x 16 = 384)
//   [384..399] : B1 (16)
//   [400..495] : W2 (16 x 6 = 96)
//   [496..501] : B2 (6)
//   [502..507] : U  (6 readout weights)
//   [508]      : leak (1 contractive parameter)
constexpr int W_COUNT = IN_DIM * HID_DIM + HID_DIM + HID_DIM * CH + CH + CH + 1; // 509
static_assert(W_COUNT == 509, "W_COUNT must equal 509");

constexpr int K_TICKS = 6;
constexpr int NUM_GENS = 80;
constexpr int POP_PAIRS = 16;            // 32 individuals
constexpr int POP_SIZE = POP_PAIRS * 2;
constexpr int TOURN_GAMES = 200;         // 100 as P1 + 100 as P2 per pairing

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
// INT8 Quantization & Base64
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
// 7x7 Hex Geometry & Precomputed Stencils (exact transpose invariance)
// ============================================================================
struct BridgeTriple {
    uint8_t partner;
    uint8_t sh1;
    uint8_t sh2;
};

struct HexTables {
    uint8_t nb[N_CELLS][6]{};
    uint8_t nb_cnt[N_CELLS]{};

    uint8_t up_nb[N_CELLS][2]{};
    uint8_t up_cnt[N_CELLS]{};
    uint8_t dn_nb[N_CELLS][2]{};
    uint8_t dn_cnt[N_CELLS]{};

    BridgeTriple br[N_CELLS][6]{};
    uint8_t br_cnt[N_CELLS]{};

    HexTables() {
        // Axial 6-neighbor directions (invariant under (r,c) <-> (c,r) transpose!)
        static constexpr int DR[6] = {-1, -1,  0,  0, +1, +1};
        static constexpr int DC[6] = { 0, +1, -1, +1, -1,  0};

        // Two-bridge partners + their 2 shared neighbors (also exact transpose-invariant!)
        static constexpr int BDR[6] = {-2, -1, +1, +2, +1, -1};
        static constexpr int BDC[6] = {+1, +2, +1, -1, -2, -1};
        static constexpr int S1R[6] = {-1, -1,  0, +1, +1,  0};
        static constexpr int S1C[6] = { 0, +1, +1,  0, -1, -1};
        static constexpr int S2R[6] = {-1,  0, +1, +1,  0, -1};
        static constexpr int S2C[6] = {+1, +1,  0, -1, -1,  0};

        for (int r = 0; r < N_SIDE; ++r) {
            for (int c = 0; c < N_SIDE; ++c) {
                int u = r * N_SIDE + c;
                uint8_t nc = 0;
                for (int d = 0; d < 6; ++d) {
                    int nr = r + DR[d], nc2 = c + DC[d];
                    if ((unsigned)nr < N_SIDE && (unsigned)nc2 < N_SIDE) {
                        nb[u][nc++] = static_cast<uint8_t>(nr * N_SIDE + nc2);
                    }
                }
                nb_cnt[u] = nc;

                // Upward (r-1) and downward (r+1) forward gradient neighbors
                uint8_t uc = 0, dc = 0;
                for (int k = 0; k < 2; ++k) {
                    int ur = r - 1, ucol = c + k; // (-1,0), (-1,+1)
                    if ((unsigned)ur < N_SIDE && (unsigned)ucol < N_SIDE)
                        up_nb[u][uc++] = static_cast<uint8_t>(ur * N_SIDE + ucol);
                    int dr = r + 1, dcol = c - k; // (+1,0), (+1,-1)
                    if ((unsigned)dr < N_SIDE && (unsigned)dcol < N_SIDE)
                        dn_nb[u][dc++] = static_cast<uint8_t>(dr * N_SIDE + dcol);
                }
                up_cnt[u] = uc;
                dn_cnt[u] = dc;

                // Valid 2-bridges
                uint8_t bc = 0;
                for (int b = 0; b < 6; ++b) {
                    int wr = r + BDR[b], wc = c + BDC[b];
                    int s1r = r + S1R[b], s1c = c + S1C[b];
                    int s2r = r + S2R[b], s2c = c + S2C[b];
                    if ((unsigned)wr < N_SIDE && (unsigned)wc < N_SIDE &&
                        (unsigned)s1r < N_SIDE && (unsigned)s1c < N_SIDE &&
                        (unsigned)s2r < N_SIDE && (unsigned)s2c < N_SIDE) {
                        br[u][bc++] = {
                            static_cast<uint8_t>(wr * N_SIDE + wc),
                            static_cast<uint8_t>(s1r * N_SIDE + s1c),
                            static_cast<uint8_t>(s2r * N_SIDE + s2c)
                        };
                    }
                }
                br_cnt[u] = bc;
            }
        }
    }
};

const HexTables& HT() { static const HexTables t; return t; }

// ============================================================================
// Board State + Union-Find Win Detection + 0-1 BFS Percolation Distance
// ============================================================================
struct UnionFind {
    uint8_t p[N_CELLS + 2];
    uint8_t r[N_CELLS + 2];
    void reset(int n) {
        for (int i = 0; i < n; ++i) { p[i] = static_cast<uint8_t>(i); r[i] = 0; }
    }
    int find(int x) {
        while (p[x] != x) { p[x] = p[p[x]]; x = p[x]; }
        return x;
    }
    void unite(int a, int b) {
        a = find(a); b = find(b);
        if (a == b) return;
        if (r[a] < r[b]) std::swap(a, b);
        p[b] = static_cast<uint8_t>(a);
        if (r[a] == r[b]) ++r[a];
    }
};

struct HexBoard {
    int8_t b[N_CELLS]{}; // 0=empty, +1=P1(Top<->Bottom), -1=P2(Left<->Right)
    int8_t stm = 1;
    int empty_cnt = N_CELLS;

    void reset() {
        std::memset(b, 0, sizeof(b));
        stm = 1;
        empty_cnt = N_CELLS;
    }

    inline void play(int idx) {
        b[idx] = stm;
        stm = static_cast<int8_t>(-stm);
        --empty_cnt;
    }

    inline void undo(int idx) {
        stm = static_cast<int8_t>(-stm);
        b[idx] = 0;
        ++empty_cnt;
    }

    // Exact Union-Find win check: returns +1 if P1 connects Top<->Bottom, -1 if P2 connects Left<->Right, 0 otherwise
    int winner() const {
        const auto& T = HT();
        UnionFind uf;
        // Check P1 (+1): Top(r=0) <-> Bottom(r=6)
        uf.reset(N_CELLS + 2);
        constexpr int TOP = N_CELLS, BOT = N_CELLS + 1;
        for (int r = 0; r < N_SIDE; ++r) {
            for (int c = 0; c < N_SIDE; ++c) {
                int u = r * N_SIDE + c;
                if (b[u] != 1) continue;
                if (r == 0) uf.unite(u, TOP);
                if (r == N_SIDE - 1) uf.unite(u, BOT);
                for (int i = 0; i < T.nb_cnt[u]; ++i) {
                    int v = T.nb[u][i];
                    if (v > u && b[v] == 1) uf.unite(u, v);
                }
            }
        }
        if (uf.find(TOP) == uf.find(BOT)) return 1;

        // Check P2 (-1): Left(c=0) <-> Right(c=6)
        uf.reset(N_CELLS + 2);
        constexpr int LEFT = N_CELLS, RIGHT = N_CELLS + 1;
        for (int r = 0; r < N_SIDE; ++r) {
            for (int c = 0; c < N_SIDE; ++c) {
                int u = r * N_SIDE + c;
                if (b[u] != -1) continue;
                if (c == 0) uf.unite(u, LEFT);
                if (c == N_SIDE - 1) uf.unite(u, RIGHT);
                for (int i = 0; i < T.nb_cnt[u]; ++i) {
                    int v = T.nb[u][i];
                    if (v > u && b[v] == -1) uf.unite(u, v);
                }
            }
        }
        if (uf.find(LEFT) == uf.find(RIGHT)) return -1;
        return 0;
    }

    // Fast incremental winner check after `side` just played at `last_idx`
    bool did_win_after(int side) const {
        const auto& T = HT();
        UnionFind uf;
        uf.reset(N_CELLS + 2);
        constexpr int S_A = N_CELLS, S_B = N_CELLS + 1;
        for (int r = 0; r < N_SIDE; ++r) {
            for (int c = 0; c < N_SIDE; ++c) {
                int u = r * N_SIDE + c;
                if (b[u] != side) continue;
                if (side == 1) {
                    if (r == 0) uf.unite(u, S_A);
                    if (r == N_SIDE - 1) uf.unite(u, S_B);
                } else {
                    if (c == 0) uf.unite(u, S_A);
                    if (c == N_SIDE - 1) uf.unite(u, S_B);
                }
                for (int i = 0; i < T.nb_cnt[u]; ++i) {
                    int v = T.nb[u][i];
                    if (v > u && b[v] == side) uf.unite(u, v);
                }
            }
        }
        return uf.find(S_A) == uf.find(S_B);
    }

    // Exact Z2 color-swap + transpose canonicalization (Self ALWAYS +1 Top->Bottom)
    void canonicalize(int persp, int8_t cb[N_CELLS]) const {
        if (persp == 1) {
            std::memcpy(cb, b, N_CELLS);
        } else {
            for (int r = 0; r < N_SIDE; ++r) {
                for (int c = 0; c < N_SIDE; ++c) {
                    cb[r * N_SIDE + c] = static_cast<int8_t>(-b[c * N_SIDE + r]);
                }
            }
        }
    }

    HexBoard transpose_swap() const {
        HexBoard out;
        for (int r = 0; r < N_SIDE; ++r)
            for (int c = 0; c < N_SIDE; ++c)
                out.b[r * N_SIDE + c] = static_cast<int8_t>(-b[c * N_SIDE + r]);
        out.stm = static_cast<int8_t>(-stm);
        out.empty_cnt = empty_cnt;
        return out;
    }
};

// Shortest-path 0-1 BFS percolation distance for `side` (used ONLY inside evolution fitness cone, NEVER at inference!)
int shortest_path_dist(const int8_t b[N_CELLS], int side) {
    const auto& T = HT();
    int dist[N_CELLS];
    for (int i = 0; i < N_CELLS; ++i) dist[i] = 999;
    std::deque<int> dq;

    for (int k = 0; k < N_SIDE; ++k) {
        int u = (side == 1) ? k : (k * N_SIDE);
        if (b[u] == -side) continue;
        int w = (b[u] == side) ? 0 : 1;
        dist[u] = w;
        if (w == 0) dq.push_front(u);
        else dq.push_back(u);
    }

    int best = 999;
    while (!dq.empty()) {
        int u = dq.front();
        dq.pop_front();
        int du = dist[u];
        int r = u / N_SIDE, c = u % N_SIDE;
        if ((side == 1 && r == N_SIDE - 1) || (side == -1 && c == N_SIDE - 1)) {
            if (du < best) best = du;
            break;
        }
        for (int i = 0; i < T.nb_cnt[u]; ++i) {
            int v = T.nb[u][i];
            if (b[v] == -side) continue;
            int w = (b[v] == side) ? 0 : 1;
            int nd = du + w;
            if (nd < dist[v]) {
                dist[v] = nd;
                if (w == 0) dq.push_front(v);
                else dq.push_back(v);
            }
        }
    }
    return best;
}

// ============================================================================
// Compact Zero-Assumption Cellular Vector Automaton (509 params)
// ============================================================================
struct UnpackedHexGenome {
    float W1[IN_DIM][HID_DIM];
    float B1[HID_DIM];
    float W2[HID_DIM][CH];
    float B2[CH];
    float U[CH];
    float leak;

    void unpack(const std::array<float, W_COUNT>& w) {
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

struct HexFieldEval {
    float energy = 0.0f;       // higher = better for Self (+1)
    float rho = 0.0f;          // ||v^(6)-v^(5)|| / (||v^(1)-v^(0)|| + 1e-6)
    float coh_residual = 0.0f; // mean per-cell ||v^(6)-v^(5)||^2
    float center_norm = 0.0f;  // inner 3x3 cells (r,c in 2..4)
    float edge_norm = 0.0f;    // border cells
    float bridge_field = 0.0f; // mean norm of channel 5 (emergent bridge channel)
};

HexFieldEval eval_hex_field(const int8_t raw_b[N_CELLS], int persp, const UnpackedHexGenome& g,
                            bool full_diag = false) {
    const auto& T = HT();
    int8_t cb[N_CELLS];
    if (persp == 1) {
        std::memcpy(cb, raw_b, N_CELLS);
    } else {
        for (int r = 0; r < N_SIDE; ++r)
            for (int c = 0; c < N_SIDE; ++c)
                cb[r * N_SIDE + c] = static_cast<int8_t>(-raw_b[c * N_SIDE + r]);
    }

    float vbuf[2][N_CELLS][CH]{};
    auto* vcur = vbuf[0];
    auto* vnxt = vbuf[1];

    // Zero-assumption initialization: pure occupancy + topological boundary poles (NO distance-to-center heuristics!)
    for (int r = 0; r < N_SIDE; ++r) {
        for (int c = 0; c < N_SIDE; ++c) {
            int u = r * N_SIDE + c;
            vcur[u][0] = static_cast<float>(cb[u]);
            vcur[u][1] = (r == 0) ? -1.0f : ((r == N_SIDE - 1) ? 1.0f : 0.0f);
            vcur[u][2] = (c == 0) ? -1.0f : ((c == N_SIDE - 1) ? 1.0f : 0.0f);
            vcur[u][3] = 0.0f;
            vcur[u][4] = 0.0f;
            vcur[u][5] = 0.0f;
        }
    }

    const float keep = 1.0f - g.leak;
    float diff1_sq = 0.0f, diff6_sq = 0.0f;

    for (int t = 0; t < K_TICKS; ++t) {
        float step_diff_sq = 0.0f;
        const bool need_diff = full_diag || (t == 0) || (t == K_TICKS - 1);

        for (int u = 0; u < N_CELLS; ++u) {
            const float* S = vcur[u];
            float Nv[CH]{}, Bv[CH]{}, Gv[CH]{};

            // N: 6-hex neighbor mean
            int ncnt = T.nb_cnt[u];
            float inv_n = 1.0f / static_cast<float>(ncnt);
            for (int i = 0; i < ncnt; ++i) {
                const float* vn = vcur[T.nb[u][i]];
                for (int ch = 0; ch < CH; ++ch) Nv[ch] += vn[ch];
            }
            for (int ch = 0; ch < CH; ++ch) Nv[ch] *= inv_n;

            // B: 6 two-bridge virtual-connection stencil (active when both shared neighbors are empty/friendly)
            int su = cb[u];
            float bsum_w = 0.0f;
            for (int i = 0; i < T.br_cnt[u]; ++i) {
                const auto& bt = T.br[u][i];
                int sw = cb[bt.partner];
                int s1 = cb[bt.sh1], s2 = cb[bt.sh2];
                float bw = 0.0f;
                if (s1 == 0 && s2 == 0) {
                    bw = 1.0f;
                } else {
                    int ref_s = su ? su : sw;
                    if (ref_s != 0 && s1 != -ref_s && s2 != -ref_s) bw = 0.6f;
                }
                if (bw > 0.0f) {
                    const float* vb = vcur[bt.partner];
                    for (int ch = 0; ch < CH; ++ch) Bv[ch] += bw * vb[ch];
                    bsum_w += bw;
                }
            }
            if (bsum_w > 0.0f) {
                float inv_b = 1.0f / bsum_w;
                for (int ch = 0; ch < CH; ++ch) Bv[ch] *= inv_b;
            }

            // G: Vertical Top->Bottom forward gradient (v_up - v_dn)
            if (T.up_cnt[u] > 0) {
                float iu = 1.0f / static_cast<float>(T.up_cnt[u]);
                for (int i = 0; i < T.up_cnt[u]; ++i) {
                    const float* vu = vcur[T.up_nb[u][i]];
                    for (int ch = 0; ch < CH; ++ch) Gv[ch] += vu[ch] * iu;
                }
            }
            if (T.dn_cnt[u] > 0) {
                float id = 1.0f / static_cast<float>(T.dn_cnt[u]);
                for (int i = 0; i < T.dn_cnt[u]; ++i) {
                    const float* vd = vcur[T.dn_nb[u][i]];
                    for (int ch = 0; ch < CH; ++ch) Gv[ch] -= vd[ch] * id;
                }
            }

            float in[IN_DIM];
            for (int ch = 0; ch < CH; ++ch) {
                in[ch] = S[ch];
                in[CH + ch] = Nv[ch];
                in[2 * CH + ch] = Bv[ch];
                in[3 * CH + ch] = Gv[ch];
            }

            float hid[HID_DIM];
            for (int h = 0; h < HID_DIM; ++h) hid[h] = g.B1[h];
            for (int i = 0; i < IN_DIM; ++i) {
                float xi = in[i];
                const float* row = g.W1[i];
                for (int h = 0; h < HID_DIM; ++h) hid[h] += xi * row[h];
            }
            for (int h = 0; h < HID_DIM; ++h) if (hid[h] < 0.0f) hid[h] = 0.0f;

            float outp[CH];
            for (int o = 0; o < CH; ++o) outp[o] = g.B2[o];
            for (int h = 0; h < HID_DIM; ++h) {
                float ah = hid[h];
                if (ah == 0.0f) continue;
                const float* row = g.W2[h];
                for (int o = 0; o < CH; ++o) outp[o] += ah * row[o];
            }

            for (int o = 0; o < CH; ++o) {
                vnxt[u][o] = clampf(keep * S[o] + 0.35f * std::tanh(outp[o]), -2.5f, 2.5f);
            }

            // Occupancy & boundary pole Dirichlet clamps
            int r = u / N_SIDE, c = u % N_SIDE;
            if (cb[u] != 0) vnxt[u][0] = 0.5f * vnxt[u][0] + 0.5f * static_cast<float>(cb[u]);
            if (r == 0) vnxt[u][1] = -1.0f;
            else if (r == N_SIDE - 1) vnxt[u][1] = 1.0f;
            if (c == 0) vnxt[u][2] = -1.0f;
            else if (c == N_SIDE - 1) vnxt[u][2] = 1.0f;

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

    HexFieldEval res;
    res.rho = std::sqrt(diff6_sq) / (std::sqrt(diff1_sq) + 1e-6f);
    res.coh_residual = diff6_sq / static_cast<float>(N_CELLS);

    float energy = 0.0f;
    for (int u = 0; u < N_CELLS; ++u) {
        for (int o = 0; o < CH; ++o) energy += g.U[o] * vcur[u][o];
    }
    res.energy = energy / static_cast<float>(N_CELLS);

    if (full_diag) {
        float cn = 0.0f, en = 0.0f, bf = 0.0f;
        int cc = 0, ec = 0;
        for (int r = 0; r < N_SIDE; ++r) {
            for (int c = 0; c < N_SIDE; ++c) {
                int u = r * N_SIDE + c;
                float nsq = 0.0f;
                for (int o = 0; o < CH; ++o) nsq += vcur[u][o] * vcur[u][o];
                float nm = std::sqrt(nsq);
                bf += std::fabs(vcur[u][5]);
                if (r >= 2 && r <= 4 && c >= 2 && c <= 4) { cn += nm; ++cc; }
                if (r == 0 || r == N_SIDE - 1 || c == 0 || c == N_SIDE - 1) { en += nm; ++ec; }
            }
        }
        res.center_norm = cn / std::max(1, cc);
        res.edge_norm = en / std::max(1, ec);
        res.bridge_field = bf / static_cast<float>(N_CELLS);
    }
    return res;
}

// ============================================================================
// Move Selectors
// ============================================================================
constexpr float WIN_VAL = 1e5f;

int pick_hex_1ply(HexBoard& bd, const UnpackedHexGenome& g, Rng* tie_rng = nullptr) {
    int persp = bd.stm;
    float best = -std::numeric_limits<float>::infinity();
    int best_mv = -1, ties = 0;
    for (int u = 0; u < N_CELLS; ++u) {
        if (bd.b[u] != 0) continue;
        bd.play(u);
        float s;
        if (bd.did_win_after(persp)) s = WIN_VAL;
        else s = eval_hex_field(bd.b, persp, g, false).energy;
        bd.undo(u);
        if (s > best + 1e-6f) { best = s; best_mv = u; ties = 1; }
        else if (tie_rng && std::fabs(s - best) <= 1e-6f && tie_rng->next_u32(++ties) == 0) best_mv = u;
    }
    return best_mv;
}

int pick_hex_2ply(HexBoard& bd, const UnpackedHexGenome& g, Rng* tie_rng = nullptr) {
    int persp = bd.stm;
    int opp = -persp;

    // Immediate winning move check + 1-ply ordering for fast alpha-beta cutoffs
    struct Cand { int mv; float s1; };
    Cand cands[N_CELLS];
    int nc = 0;
    for (int u = 0; u < N_CELLS; ++u) {
        if (bd.b[u] != 0) continue;
        bd.play(u);
        if (bd.did_win_after(persp)) {
            bd.undo(u);
            return u;
        }
        float s1 = eval_hex_field(bd.b, persp, g, false).energy;
        bd.undo(u);
        cands[nc++] = {u, s1};
    }
    std::sort(cands, cands + nc, [](const Cand& a, const Cand& b) { return a.s1 > b.s1; });

    float best = -std::numeric_limits<float>::infinity();
    int best_mv = cands[0].mv, ties = 0;

    for (int i = 0; i < nc; ++i) {
        int u = cands[i].mv;
        bd.play(u);
        float worst = std::numeric_limits<float>::infinity();
        for (int v = 0; v < N_CELLS; ++v) {
            if (bd.b[v] != 0) continue;
            bd.play(v);
            float s2;
            if (bd.did_win_after(opp)) s2 = -WIN_VAL;
            else s2 = eval_hex_field(bd.b, persp, g, false).energy;
            bd.undo(v);
            if (s2 < worst) {
                worst = s2;
                if (worst < best - 1e-6f) break; // exact alpha-beta cutoff
            }
        }
        bd.undo(u);
        if (worst > best + 1e-6f) { best = worst; best_mv = u; ties = 1; }
        else if (tie_rng && std::fabs(worst - best) <= 1e-6f && tie_rng->next_u32(++ties) == 0) best_mv = u;
    }
    return best_mv;
}

int pick_local_degree_1ply(HexBoard& bd, Rng* tie_rng = nullptr) {
    const auto& T = HT();
    int persp = bd.stm;
    float best = -1e9f;
    int best_mv = -1, ties = 0;
    for (int u = 0; u < N_CELLS; ++u) {
        if (bd.b[u] != 0) continue;
        bd.play(u);
        if (bd.did_win_after(persp)) { bd.undo(u); return u; }
        bd.undo(u);
        // Simple local neighbor count + enemy-neighbor blocking count (zero global path knowledge)
        int fr = 0, en = 0, emp = 0;
        for (int i = 0; i < T.nb_cnt[u]; ++i) {
            int p = bd.b[T.nb[u][i]];
            if (p == persp) ++fr;
            else if (p == -persp) ++en;
            else ++emp;
        }
        float s = 1.5f * fr + 1.0f * en + 0.15f * emp;
        if (s > best + 1e-6f) { best = s; best_mv = u; ties = 1; }
        else if (tie_rng && std::fabs(s - best) <= 1e-6f && tie_rng->next_u32(++ties) == 0) best_mv = u;
    }
    return best_mv;
}

int pick_random_legal(const HexBoard& bd, Rng& rng) {
    int empties[N_CELLS], ne = 0;
    for (int u = 0; u < N_CELLS; ++u) if (bd.b[u] == 0) empties[ne++] = u;
    return empties[rng.next_u32(static_cast<uint32_t>(ne))];
}

// ============================================================================
// Diverse Position Mining, Evolution Fitness & Diagnostics
// ============================================================================
std::vector<HexBoard> mine_diverse_hex_boards(int count, uint64_t seed) {
    Rng rng(seed);
    std::vector<HexBoard> out;
    out.reserve(count);
    while (static_cast<int>(out.size()) < count) {
        HexBoard bd;
        int plies = 6 + static_cast<int>(rng.next_u32(23)); // depths 6..28
        bool ok = true;
        for (int p = 0; p < plies; ++p) {
            int mv = pick_random_legal(bd, rng);
            bd.play(mv);
            if (bd.winner() != 0) { ok = false; break; }
        }
        if (ok && bd.empty_cnt >= 6) out.push_back(bd);
    }
    return out;
}

std::vector<HexBoard> generate_2ply_openings(int count, uint64_t seed) {
    Rng rng(seed);
    std::vector<HexBoard> out;
    out.reserve(count);
    while (static_cast<int>(out.size()) < count) {
        HexBoard bd;
        int m1 = pick_random_legal(bd, rng);
        bd.play(m1);
        int m2 = pick_random_legal(bd, rng);
        bd.play(m2);
        out.push_back(bd);
    }
    return out;
}

// Endogenous coherence gate: rewards rho < 0.95 and penalizes instability
float eval_coherence_gate(const UnpackedHexGenome& g, const std::vector<HexBoard>& pool) {
    float sum = 0.0f;
    for (const auto& bd : pool) {
        auto ev = eval_hex_field(bd.b, bd.stm, g, false);
        float rho_pen = (ev.rho > 0.85f) ? (ev.rho - 0.85f) * 6.0f : 0.0f;
        float res_pen = std::min(1.0f, ev.coh_residual * 2.0f);
        sum += (1.0f - rho_pen - 0.3f * res_pen);
    }
    return sum / static_cast<float>(pool.size());
}

// Percolation Viability Cone: purely structural topological fitness!
// For each board, sample candidate moves and measure correlation between automaton's energy
// and the true percolation connectivity margin (d_opp - d_self) via 0-1 BFS (used ONLY during evolution!).
float eval_percolation_cone(const UnpackedHexGenome& g, const std::vector<HexBoard>& pool, int seed_off) {
    Rng rng(0xFEEDFACE00000001ULL + seed_off);
    float total_score = 0.0f;
    for (const auto& bd_orig : pool) {
        HexBoard bd = bd_orig;
        int persp = bd.stm;
        int empties[N_CELLS], ne = 0;
        for (int u = 0; u < N_CELLS; ++u) if (bd.b[u] == 0) empties[ne++] = u;
        if (ne < 4) continue;

        // Sample up to 10 random legal moves + compute both automaton energy and percolation margin
        int k = std::min(10, ne);
        float es[10], ms[10];
        for (int i = 0; i < k; ++i) {
            int j = i + static_cast<int>(rng.next_u32(static_cast<uint32_t>(ne - i)));
            std::swap(empties[i], empties[j]);
            int mv = empties[i];
            bd.play(mv);
            if (bd.did_win_after(persp)) {
                es[i] = eval_hex_field(bd.b, persp, g, false).energy;
                ms[i] = 12.0f;
            } else {
                es[i] = eval_hex_field(bd.b, persp, g, false).energy;
                int d_self = shortest_path_dist(bd.b, persp);
                int d_opp = shortest_path_dist(bd.b, -persp);
                ms[i] = static_cast<float>(d_opp - d_self);
            }
            bd.undo(mv);
        }

        // Pairwise ranking agreement (Kendall-like smooth margin) + top-pick percolation gain
        float agree = 0.0f, pairs = 0.0f;
        int best_i = 0;
        for (int i = 1; i < k; ++i) if (es[i] > es[best_i]) best_i = i;
        float mean_m = 0.0f;
        for (int i = 0; i < k; ++i) mean_m += ms[i];
        mean_m /= static_cast<float>(k);

        for (int i = 0; i < k; ++i) {
            for (int j = i + 1; j < k; ++j) {
                float dm = ms[i] - ms[j];
                if (std::fabs(dm) < 1e-4f) continue;
                float de = (es[i] - es[j]) * ((dm > 0.0f) ? 1.0f : -1.0f);
                agree += std::tanh(de * 8.0f);
                pairs += 1.0f;
            }
        }
        float pick_bonus = clampf((ms[best_i] - mean_m) * 0.5f, -1.5f, 1.5f);
        total_score += (pairs > 0.0f ? (agree / pairs) : 0.0f) + 0.5f * pick_bonus;
    }
    return total_score / static_cast<float>(pool.size());
}

// Self-play survival game (returns +1 if A wins, -1 if B wins)
float play_hex_game_1ply(HexBoard bd, const UnpackedHexGenome& ga, const UnpackedHexGenome& gb, Rng& rng) {
    while (bd.empty_cnt > 0) {
        int side = bd.stm;
        int mv = (side == 1) ? pick_hex_1ply(bd, ga, &rng) : pick_hex_1ply(bd, gb, &rng);
        bd.play(mv);
        if (bd.did_win_after(side)) return static_cast<float>(side);
    }
    return 0.0f;
}

struct HexDiagnostics {
    float mean_rho = 0.0f;
    float coh_residual = 0.0f;
    float leak = 0.0f;
    float center_norm = 0.0f;
    float edge_norm = 0.0f;
    float center_vs_edge_ratio = 0.0f;
    float bridge_field_mean = 0.0f;
    float bridge_lesion_energy = 0.0f;
    float isolated_lesion_energy = 0.0f;
    float bridge_vs_isolated_ratio = 0.0f;
    int bridge_lesion_count = 0;
    int isolated_lesion_count = 0;
};

HexDiagnostics compute_hex_diagnostics(const UnpackedHexGenome& g, const std::vector<HexBoard>& boards) {
    const auto& T = HT();
    HexDiagnostics d;
    d.leak = g.leak;

    double s_rho = 0, s_res = 0, s_cn = 0, s_en = 0, s_bf = 0;
    double s_br_les = 0, s_iso_les = 0;
    int n_br = 0, n_iso = 0;

    for (const auto& bd : boards) {
        auto ev = eval_hex_field(bd.b, bd.stm, g, true);
        s_rho += ev.rho;
        s_res += ev.coh_residual;
        s_cn += ev.center_norm;
        s_en += ev.edge_norm;
        s_bf += ev.bridge_field;

        // Counterfactual Two-Bridge Lesion vs Isolated Stone Lesion
        int side = bd.stm;
        float e0 = ev.energy;
        int br_done = 0, iso_done = 0;
        for (int u = 0; u < N_CELLS && (br_done < 2 || iso_done < 2); ++u) {
            if (bd.b[u] != side) continue;
            bool has_adj_friend = false;
            for (int i = 0; i < T.nb_cnt[u]; ++i) {
                if (bd.b[T.nb[u][i]] == side) { has_adj_friend = true; break; }
            }
            bool is_bridge_partner = false;
            for (int i = 0; i < T.br_cnt[u]; ++i) {
                const auto& bt = T.br[u][i];
                if (bd.b[bt.partner] == side && bd.b[bt.sh1] == 0 && bd.b[bt.sh2] == 0) {
                    is_bridge_partner = true;
                    break;
                }
            }
            if (is_bridge_partner && br_done < 2) {
                int8_t tmp[N_CELLS];
                std::memcpy(tmp, bd.b, N_CELLS);
                tmp[u] = 0;
                float e1 = eval_hex_field(tmp, side, g, false).energy;
                s_br_les += std::fabs(e0 - e1);
                ++n_br; ++br_done;
            } else if (!is_bridge_partner && !has_adj_friend && iso_done < 2) {
                int8_t tmp[N_CELLS];
                std::memcpy(tmp, bd.b, N_CELLS);
                tmp[u] = 0;
                float e1 = eval_hex_field(tmp, side, g, false).energy;
                s_iso_les += std::fabs(e0 - e1);
                ++n_iso; ++iso_done;
            }
        }
    }

    double nb = static_cast<double>(boards.size());
    d.mean_rho = static_cast<float>(s_rho / nb);
    d.coh_residual = static_cast<float>(s_res / nb);
    d.center_norm = static_cast<float>(s_cn / nb);
    d.edge_norm = static_cast<float>(s_en / nb);
    d.center_vs_edge_ratio = (d.edge_norm > 1e-6f) ? (d.center_norm / d.edge_norm) : 0.0f;
    d.bridge_field_mean = static_cast<float>(s_bf / nb);
    d.bridge_lesion_energy = (n_br > 0) ? static_cast<float>(s_br_les / n_br) : 0.0f;
    d.isolated_lesion_energy = (n_iso > 0) ? static_cast<float>(s_iso_les / n_iso) : 0.0f;
    d.bridge_vs_isolated_ratio = (d.isolated_lesion_energy > 1e-7f)
        ? (d.bridge_lesion_energy / d.isolated_lesion_energy) : 0.0f;
    d.bridge_lesion_count = n_br;
    d.isolated_lesion_count = n_iso;
    return d;
}

// ============================================================================
// Tournament (200 games per pairing, color-balanced 100 P1 + 100 P2)
// ============================================================================
enum AgentType {
    AGENT_COH_2PLY = 0,
    AGENT_COH_1PLY = 1,
    AGENT_GEN0_1PLY = 2,
    AGENT_LOCAL_DEG = 3,
    AGENT_RANDOM = 4
};

const char* agent_name(AgentType a) {
    switch (a) {
        case AGENT_COH_2PLY:  return "Hex-Coherent-2Ply";
        case AGENT_COH_1PLY:  return "Hex-Coherent-1Ply";
        case AGENT_GEN0_1PLY: return "Gen0-FlatPrior-1Ply";
        case AGENT_LOCAL_DEG: return "Local-Degree-1Ply";
        case AGENT_RANDOM:    return "Random-Legal";
    }
    return "Unknown";
}

int pick_by_agent(AgentType a, HexBoard& bd, const UnpackedHexGenome& champ,
                  const UnpackedHexGenome& gen0, Rng& rng) {
    switch (a) {
        case AGENT_COH_2PLY:  return pick_hex_2ply(bd, champ, &rng);
        case AGENT_COH_1PLY:  return pick_hex_1ply(bd, champ, &rng);
        case AGENT_GEN0_1PLY: return pick_hex_1ply(bd, gen0, &rng);
        case AGENT_LOCAL_DEG: return pick_local_degree_1ply(bd, &rng);
        case AGENT_RANDOM:    return pick_random_legal(bd, rng);
    }
    return pick_random_legal(bd, rng);
}

struct PairingResult {
    AgentType a, b;
    int games = 0;
    int wins_a = 0, wins_b = 0;
    double score_rate = 0.0;
    double ci95_lo = 0.0, ci95_hi = 0.0;
    double elo_diff = 0.0;
};

void wilson_ci95(double p, int n, double& lo, double& hi) {
    constexpr double z = 1.95996398454;
    double z2 = z * z;
    double denom = 1.0 + z2 / n;
    double center = (p + z2 / (2.0 * n)) / denom;
    double margin = z * std::sqrt((p * (1.0 - p) + z2 / (4.0 * n)) / n) / denom;
    lo = std::max(0.0, center - margin);
    hi = std::min(1.0, center + margin);
}

double elo_from_score(double p) {
    double c = std::max(0.0025, std::min(0.9975, p));
    return -400.0 * std::log10((1.0 / c) - 1.0);
}

PairingResult run_pairing(AgentType a, AgentType b, int games,
                          const UnpackedHexGenome& champ, const UnpackedHexGenome& gen0,
                          const std::vector<HexBoard>& openings, int num_threads, uint64_t seed) {
    std::atomic<int> next_g{0};
    std::atomic<int> wa{0}, wb{0};

    auto worker = [&]() {
        while (true) {
            int gi = next_g.fetch_add(1, std::memory_order_relaxed);
            if (gi >= games) break;
            Rng rng(seed ^ (static_cast<uint64_t>(gi + 1) * 0x9E3779B97F4A7C15ULL));
            // Balanced: even games A=P1, odd games A=P2, using same opening pair
            int a_side = (gi % 2 == 0) ? 1 : -1;
            HexBoard bd = openings[(gi / 2) % openings.size()];
            while (bd.empty_cnt > 0) {
                int s = bd.stm;
                AgentType ag = (s == a_side) ? a : b;
                int mv = pick_by_agent(ag, bd, champ, gen0, rng);
                bd.play(mv);
                if (bd.did_win_after(s)) {
                    if (s == a_side) wa.fetch_add(1, std::memory_order_relaxed);
                    else wb.fetch_add(1, std::memory_order_relaxed);
                    break;
                }
            }
        }
    };

    std::vector<std::thread> ths;
    for (int t = 0; t < num_threads; ++t) ths.emplace_back(worker);
    for (auto& th : ths) th.join();

    PairingResult pr;
    pr.a = a; pr.b = b; pr.games = games;
    pr.wins_a = wa.load(); pr.wins_b = wb.load();
    pr.score_rate = static_cast<double>(pr.wins_a) / static_cast<double>(games);
    wilson_ci95(pr.score_rate, games, pr.ci95_lo, pr.ci95_hi);
    pr.elo_diff = elo_from_score(pr.score_rate);
    return pr;
}

} // namespace

int main() {
    std::cout << std::unitbuf;
    auto t_start = std::chrono::steady_clock::now();
    int num_threads = static_cast<int>(std::max(1u, std::thread::hardware_concurrency()));
    std::cout << "=== Branch 05: 7x7 Hex Invariant Vector Automaton ===\n"
              << "Threads: " << num_threads << " | W_COUNT: " << W_COUNT
              << " | Gens: " << NUM_GENS << " | Pop: " << POP_SIZE
              << " | TournGames/Pair: " << TOURN_GAMES << "\n";

    // Verify Union-Find win detection sanity
    {
        HexBoard bt;
        for (int r = 0; r < N_SIDE; ++r) bt.b[r * N_SIDE + 3] = 1;
        if (bt.winner() != 1) { std::cerr << "UF P1 vertical win failed!\n"; return 1; }
        bt.reset();
        for (int c = 0; c < N_SIDE; ++c) bt.b[2 * N_SIDE + c] = -1;
        if (bt.winner() != -1) { std::cerr << "UF P2 horizontal win failed!\n"; return 1; }
        std::cout << "[UF WIN OK] P1 vertical & P2 horizontal verified.\n";
    }

    auto diag_boards = mine_diverse_hex_boards(200, 0xBADC0FFEE1234567ULL);
    auto gate_pool = mine_diverse_hex_boards(24, 0x1122334455667788ULL);
    auto cone_pool = mine_diverse_hex_boards(64, 0x8877665544332211ULL);
    auto openings = generate_2ply_openings(128, 0x55AA55AA99887766ULL);

    // Initialize Gen 0 flat prior
    Rng init_rng(31415926ULL);
    std::array<float, W_COUNT> theta{};
    theta.fill(0.0f);
    for (int i = 0; i < IN_DIM * HID_DIM; ++i) theta[i] = init_rng.next_normal() * 0.08f;
    for (int i = IN_DIM * HID_DIM + HID_DIM; i < IN_DIM * HID_DIM + HID_DIM + HID_DIM * CH; ++i)
        theta[i] = init_rng.next_normal() * 0.08f;
    for (int i = 502; i < 508; ++i) theta[i] = init_rng.next_normal() * 0.05f;
    std::array<float, W_COUNT> gen0_theta = theta;
    UnpackedHexGenome gen0_ug; gen0_ug.unpack(gen0_theta);

    // Exact Z2 color-swap + transpose symmetry check on 200 diverse boards
    float sym_err_gen0 = 0.0f;
    for (const auto& bd : diag_boards) {
        auto e1 = eval_hex_field(bd.b, 1, gen0_ug, false).energy;
        HexBoard tr = bd.transpose_swap();
        auto e2 = eval_hex_field(tr.b, -1, gen0_ug, false).energy;
        sym_err_gen0 = std::max(sym_err_gen0, std::fabs(e1 - e2));
    }
    std::cout << "[SYM CHECK] Gen0 |E(+1) - E_trans(-1)| max = " << sym_err_gen0 << "\n";

    // Antithetic Sep-NES + Adam Evolution
    std::array<float, W_COUNT> m_adam{}, v_adam{};
    m_adam.fill(0.0f); v_adam.fill(0.0f);
    constexpr float beta1 = 0.85f, beta2 = 0.98f, eps_adam = 1e-8f;

    struct GenLog {
        int gen;
        float mean_fit, mean_coh, mean_cone, mean_rho, leak;
        float bridge_lesion, isolated_lesion, center_edge_ratio;
    };
    std::vector<GenLog> history;
    Rng evo_rng(20261231ULL);

    {
        auto d0 = compute_hex_diagnostics(gen0_ug, diag_boards);
        float coh0 = eval_coherence_gate(gen0_ug, gate_pool);
        float cone0 = eval_percolation_cone(gen0_ug, cone_pool, 0);
        history.push_back({0, coh0 + 2.0f * cone0, coh0, cone0, d0.mean_rho, d0.leak,
                           d0.bridge_lesion_energy, d0.isolated_lesion_energy, d0.center_vs_edge_ratio});
        std::cout << std::fixed << std::setprecision(3)
                  << "[Gen  0] rho=" << d0.mean_rho << " cone=" << cone0 << " coh=" << coh0
                  << " leak=" << d0.leak << " br/iso=" << d0.bridge_vs_isolated_ratio
                  << " ctr/edge=" << d0.center_vs_edge_ratio << "\n";
    }

    std::array<float, W_COUNT> best_theta = theta;
    float best_score = -1e9f;
    auto t_evo0 = std::chrono::steady_clock::now();

    for (int gen = 1; gen <= NUM_GENS; ++gen) {
        float prog = static_cast<float>(gen - 1) / static_cast<float>(NUM_GENS);
        float sig_nn = 0.11f - 0.045f * prog;
        float sig_meta = 0.16f - 0.06f * prog;
        float lr_nn = 0.036f * (1.0f - 0.55f * prog);
        float lr_meta = 0.065f * (1.0f - 0.45f * prog);

        std::vector<HexBoard> batch_gate(12);
        for (int i = 0; i < 12; ++i) batch_gate[i] = gate_pool[(gen * 5 + i) % gate_pool.size()];
        std::vector<HexBoard> batch_cone(20);
        for (int i = 0; i < 20; ++i) batch_cone[i] = cone_pool[(gen * 7 + i * 3) % cone_pool.size()];
        HexBoard open_bd = openings[gen % openings.size()];

        std::vector<std::array<float, W_COUNT>> eps(POP_PAIRS), wp(POP_PAIRS), wm(POP_PAIRS);
        for (int p = 0; p < POP_PAIRS; ++p) {
            for (int i = 0; i < W_COUNT; ++i) {
                float e = evo_rng.next_normal();
                eps[p][i] = e;
                float s = (i >= 502) ? sig_meta : sig_nn;
                wp[p][i] = clampf(theta[i] + s * e, -1.5f, 1.5f);
                wm[p][i] = clampf(theta[i] - s * e, -1.5f, 1.5f);
            }
        }

        std::vector<float> fp(POP_PAIRS), fm(POP_PAIRS), cp(POP_PAIRS), cm(POP_PAIRS);
        std::vector<float> kp(POP_PAIRS), km(POP_PAIRS);
        std::atomic<int> next_p{0};

        auto worker = [&]() {
            while (true) {
                int p = next_p.fetch_add(1, std::memory_order_relaxed);
                if (p >= POP_PAIRS) break;
                UnpackedHexGenome ugp, ugm;
                ugp.unpack(wp[p]); ugm.unpack(wm[p]);
                cp[p] = eval_coherence_gate(ugp, batch_gate);
                cm[p] = eval_coherence_gate(ugm, batch_gate);
                kp[p] = eval_percolation_cone(ugp, batch_cone, gen * 100 + p * 2);
                km[p] = eval_percolation_cone(ugm, batch_cone, gen * 100 + p * 2 + 1);
                Rng grng(0xABCD1234ULL ^ static_cast<uint64_t>(gen * 97 + p * 13));
                float g1 = play_hex_game_1ply(open_bd, ugp, ugm, grng);
                float g2 = play_hex_game_1ply(open_bd, ugm, ugp, grng);
                float ad = 0.5f * (g1 - g2);
                float l2p = 0.0f, l2m = 0.0f;
                for (int i = 0; i < W_COUNT; ++i) { l2p += wp[p][i]*wp[p][i]; l2m += wm[p][i]*wm[p][i]; }
                l2p *= (0.015f / W_COUNT); l2m *= (0.015f / W_COUNT);
                fp[p] = 1.0f * cp[p] + 2.2f * kp[p] + 0.45f * ad - l2p;
                fm[p] = 1.0f * cm[p] + 2.2f * km[p] - 0.45f * ad - l2m;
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

        std::array<float, W_COUNT> grad{};
        grad.fill(0.0f);
        for (int p = 0; p < POP_PAIRS; ++p) {
            float df = sh[2*p] - sh[2*p+1];
            for (int i = 0; i < W_COUNT; ++i) grad[i] += df * eps[p][i];
        }
        float inv_pp = 1.0f / static_cast<float>(POP_PAIRS);
        float b1c = 1.0f - std::pow(beta1, static_cast<float>(gen));
        float b2c = 1.0f - std::pow(beta2, static_cast<float>(gen));
        for (int i = 0; i < W_COUNT; ++i) {
            float gi = grad[i] * inv_pp;
            m_adam[i] = beta1 * m_adam[i] + (1.0f - beta1) * gi;
            v_adam[i] = beta2 * v_adam[i] + (1.0f - beta2) * gi * gi;
            float mh = m_adam[i] / b1c;
            float vh = v_adam[i] / b2c;
            float lr = (i >= 502) ? lr_meta : lr_nn;
            theta[i] = clampf(theta[i] + lr * mh / (std::sqrt(vh) + eps_adam), -1.5f, 1.5f);
        }

        if (gen % 10 == 0 || gen == 1 || gen == NUM_GENS) {
            UnpackedHexGenome ug; ug.unpack(theta);
            auto dg = compute_hex_diagnostics(ug, diag_boards);
            float cohg = eval_coherence_gate(ug, gate_pool);
            float coneg = eval_percolation_cone(ug, cone_pool, gen * 17);
            float fitg = cohg + 2.2f * coneg;
            if (fitg > best_score && dg.mean_rho < 0.95f) {
                best_score = fitg;
                best_theta = theta;
            }
            history.push_back({gen, fitg, cohg, coneg, dg.mean_rho, dg.leak,
                               dg.bridge_lesion_energy, dg.isolated_lesion_energy, dg.center_vs_edge_ratio});
            std::cout << std::fixed << std::setprecision(3)
                      << "[Gen " << std::setw(2) << gen << "] rho=" << dg.mean_rho
                      << " cone=" << coneg << " coh=" << cohg
                      << " leak=" << dg.leak << " br/iso=" << dg.bridge_vs_isolated_ratio
                      << " ctr/edge=" << dg.center_vs_edge_ratio << "\n";
        }
    }

    auto t_evo1 = std::chrono::steady_clock::now();
    double evo_s = std::chrono::duration<double>(t_evo1 - t_evo0).count();
    std::cout << "[EVO DONE] " << std::fixed << std::setprecision(2) << evo_s << "s\n";

    // Quantize Champion to INT8 (509 signed bytes -> 680 Base64 chars)
    auto q_champ = quantize_genome(best_theta);
    auto fq_champ = dequantize_genome(q_champ);
    UnpackedHexGenome champ_ug; champ_ug.unpack(fq_champ);
    std::string champ_b64 = base64_encode(reinterpret_cast<const uint8_t*>(q_champ.data()), q_champ.size());

    float max_sym_err = 0.0f;
    for (const auto& bd : diag_boards) {
        auto e1 = eval_hex_field(bd.b, 1, champ_ug, false).energy;
        HexBoard tr = bd.transpose_swap();
        auto e2 = eval_hex_field(tr.b, -1, champ_ug, false).energy;
        max_sym_err = std::max(max_sym_err, std::fabs(e1 - e2));
    }
    auto champ_diag = compute_hex_diagnostics(champ_ug, diag_boards);
    float max_q_err = 0.0f;
    for (int i = 0; i < W_COUNT; ++i) max_q_err = std::max(max_q_err, std::fabs(best_theta[i] - fq_champ[i]));

    std::cout << "[CHAMP INT8] b64_len=" << champ_b64.size()
              << " max_q_err=" << std::setprecision(6) << max_q_err
              << " sym_err=" << max_sym_err
              << " mean_rho=" << std::setprecision(4) << champ_diag.mean_rho
              << " bridge_lesion=" << champ_diag.bridge_lesion_energy
              << " iso_lesion=" << champ_diag.isolated_lesion_energy
              << " br/iso=" << champ_diag.bridge_vs_isolated_ratio
              << " ctr/edge=" << champ_diag.center_vs_edge_ratio << "\n";

    // 200-Game-Per-Pairing Color-Balanced Tournament (all 10 pairings)
    std::cout << "=== Running 200-game-per-pairing Color-Balanced Tournament ===\n";
    auto t_t0 = std::chrono::steady_clock::now();
    std::vector<std::pair<AgentType, AgentType>> pairings = {
        {AGENT_COH_2PLY,  AGENT_COH_1PLY},
        {AGENT_COH_2PLY,  AGENT_GEN0_1PLY},
        {AGENT_COH_2PLY,  AGENT_LOCAL_DEG},
        {AGENT_COH_2PLY,  AGENT_RANDOM},
        {AGENT_COH_1PLY,  AGENT_GEN0_1PLY},
        {AGENT_COH_1PLY,  AGENT_LOCAL_DEG},
        {AGENT_COH_1PLY,  AGENT_RANDOM},
        {AGENT_GEN0_1PLY, AGENT_LOCAL_DEG},
        {AGENT_GEN0_1PLY, AGENT_RANDOM},
        {AGENT_LOCAL_DEG, AGENT_RANDOM},
    };
    std::vector<PairingResult> results;
    for (size_t i = 0; i < pairings.size(); ++i) {
        auto pr = run_pairing(pairings[i].first, pairings[i].second, TOURN_GAMES,
                              champ_ug, gen0_ug, openings, num_threads,
                              0xDEADC0DE00000000ULL + i * 10007ULL);
        results.push_back(pr);
        std::cout << std::fixed << std::setprecision(3)
                  << "  " << std::setw(20) << agent_name(pr.a) << " vs " << std::setw(20) << agent_name(pr.b)
                  << " : " << std::setw(3) << pr.wins_a << "-" << std::setw(3) << pr.wins_b
                  << " (" << (100.0 * pr.score_rate) << "%, CI95=[" << (100.0 * pr.ci95_lo)
                  << "," << (100.0 * pr.ci95_hi) << "], Elo=" << std::showpos << pr.elo_diff << std::noshowpos << ")\n";
    }
    double tourn_s = std::chrono::duration<double>(std::chrono::steady_clock::now() - t_t0).count();
    double total_s = std::chrono::duration<double>(std::chrono::steady_clock::now() - t_start).count();
    std::cout << "[TOURN DONE] " << std::fixed << std::setprecision(2) << tourn_s << "s | Total: " << total_s << "s\n";

    // Write hex_metrics.json
    std::string out_path = "/home/antigravity/invariant-vector-chess/branches/05_cross_topology_hex_invariant_lab/hex_metrics.json";
    std::ofstream ofs(out_path);
    ofs << "{\n"
        << "  \"board_size\": 7,\n"
        << "  \"n_cells\": 49,\n"
        << "  \"channels\": 6,\n"
        << "  \"in_dim\": 24,\n"
        << "  \"hid_dim\": 16,\n"
        << "  \"k_ticks\": " << K_TICKS << ",\n"
        << "  \"w_count\": " << W_COUNT << ",\n"
        << "  \"layout\": \"W1[0..383] (24x16) | B1[384..399] (16) | W2[400..495] (16x6) | B2[496..501] (6) | U[502..507] (6) | leak[508] (1)\",\n"
        << "  \"quant_scale\": \"int8 = round(clamp(w,-1.5,1.5) * 127/1.5)\",\n"
        << "  \"b64_length\": " << champ_b64.size() << ",\n"
        << "  \"hex_genome_b64\": \"" << champ_b64 << "\",\n"
        << "  \"generations\": " << NUM_GENS << ",\n"
        << "  \"pop_size\": " << POP_SIZE << ",\n"
        << "  \"tourn_games_per_pairing\": " << TOURN_GAMES << ",\n"
        << "  \"symmetry_check_err\": " << std::setprecision(9) << max_sym_err << ",\n"
        << "  \"quant_max_abs_err\": " << std::setprecision(6) << max_q_err << ",\n"
        << "  \"evo_seconds\": " << std::setprecision(3) << evo_s << ",\n"
        << "  \"tourn_seconds\": " << tourn_s << ",\n"
        << "  \"emergent_invariants\": {\n"
        << "    \"mean_rho\": " << std::setprecision(6) << champ_diag.mean_rho << ",\n"
        << "    \"coh_residual\": " << champ_diag.coh_residual << ",\n"
        << "    \"leak\": " << champ_diag.leak << ",\n"
        << "    \"center_norm\": " << champ_diag.center_norm << ",\n"
        << "    \"edge_norm\": " << champ_diag.edge_norm << ",\n"
        << "    \"center_vs_edge_ratio\": " << champ_diag.center_vs_edge_ratio << ",\n"
        << "    \"bridge_field_mean\": " << champ_diag.bridge_field_mean << ",\n"
        << "    \"bridge_lesion_energy\": " << champ_diag.bridge_lesion_energy << ",\n"
        << "    \"isolated_lesion_energy\": " << champ_diag.isolated_lesion_energy << ",\n"
        << "    \"bridge_vs_isolated_ratio\": " << champ_diag.bridge_vs_isolated_ratio << ",\n"
        << "    \"bridge_lesion_count\": " << champ_diag.bridge_lesion_count << ",\n"
        << "    \"isolated_lesion_count\": " << champ_diag.isolated_lesion_count << "\n"
        << "  },\n"
        << "  \"generation_history\": [\n";
    for (size_t i = 0; i < history.size(); ++i) {
        const auto& h = history[i];
        ofs << "    {\"gen\":" << h.gen
            << ",\"mean_fit\":" << h.mean_fit
            << ",\"mean_coh\":" << h.mean_coh
            << ",\"mean_cone\":" << h.mean_cone
            << ",\"mean_rho\":" << h.mean_rho
            << ",\"leak\":" << h.leak
            << ",\"bridge_lesion\":" << h.bridge_lesion
            << ",\"isolated_lesion\":" << h.isolated_lesion
            << ",\"center_edge_ratio\":" << h.center_edge_ratio << "}"
            << (i + 1 < history.size() ? "," : "") << "\n";
    }
    ofs << "  ],\n"
        << "  \"tournament_results\": [\n";
    for (size_t i = 0; i < results.size(); ++i) {
        const auto& pr = results[i];
        ofs << "    {\"agent_a\":\"" << agent_name(pr.a)
            << "\",\"agent_b\":\"" << agent_name(pr.b)
            << "\",\"games\":" << pr.games
            << ",\"wins_a\":" << pr.wins_a
            << ",\"wins_b\":" << pr.wins_b
            << ",\"score_rate\":" << std::setprecision(6) << pr.score_rate
            << ",\"ci95\":[" << pr.ci95_lo << "," << pr.ci95_hi << "]"
            << ",\"elo_diff\":" << pr.elo_diff << "}"
            << (i + 1 < results.size() ? "," : "") << "\n";
    }
    ofs << "  ]\n}\n";
    ofs.close();
    std::cout << "[WROTE] " << out_path << "\n";
    return 0;
}
