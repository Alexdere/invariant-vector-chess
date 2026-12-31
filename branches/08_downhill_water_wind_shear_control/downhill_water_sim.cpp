// Blind Downhill Percolation (downhill_water) Continuous-Control Simulator & Benchmark
// ======================================================================================
// CORE FOCUS = STRICT NO-TREE CONTINUOUS POLAR HOMEOSTAT:
//   - 0 rollout trees, 0 spline-tracking paths, 0 future-wind/map cheating.
//   - Persistent ego-centric 16 x 8 x 6 polar back-pressure field (768 floats = 3,072 B)
//     running 4 contractive cellular ticks per 500 Hz control step.
//   - Shared local rule genome: 312 floats (1,248 B < 1.6 KB).
//   - Zero divisions / zero libm calls inside the 4x16x8x6 cellular update loop!
//
// BASELINES:
//   - Spline-PID-Tracker: fights gusts to hug straight bearing centerline.
//   - Memoryless-APF: classical Artificial Potential Field (zero persistent memory).
//   - Rollout-MPPI-16: [OUTSIDE CORE FOCUS — AUXILIARY TRAJECTORY ROLLOUT YARDSTICK]
//
// STM32H743 (480 MHz Cortex-M7 FPU) 1/3 worst-case bounds:
//   - Controller RAM <= 42,000 B | ITCM weight+code target <= 21,000 B
//   - Compute budget <= 316,000 cycles/tick (660 us hard ceiling at 500 Hz)
//
// Compile (strictly to /tmp/, delete after run):
//   g++ -std=c++20 -O3 -march=native -funroll-loops -pthread downhill_water_sim.cpp -o /tmp/downhill_water_sim

#include <algorithm>
#include <array>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <random>
#include <string>
#include <thread>
#include <vector>
#if defined(__AVX2__) && defined(__FMA__)
#include <immintrin.h>
#endif

static constexpr float PI = 3.14159265358979323846f;
static constexpr float TWO_PI = 6.28318530717958647692f;

// --- Sealed Physical Container Constants (500 Hz) ---
static constexpr float DT = 0.002f;               // 500 Hz
static constexpr float MASS = 1.8f;               // kg
static constexpr float GRAVITY = 9.81f;           // m/s^2
static constexpr float INV_G = 1.0f / GRAVITY;
static constexpr float AIRFRAME_R = 0.21f;        // 0.42 m tip-to-tip
static constexpr float SUCTION_BAND = 0.18f;      // m clearance
static constexpr float SUCTION_KS = 1.85f;        // N*m suction cliff constant
static constexpr float MAX_TWR = 3.4f;            // 3.4:1 max thrust-to-weight
static constexpr float A_MAX = MAX_TWR * GRAVITY; // 33.354 m/s^2
static constexpr float TAU_M = 0.014f;            // 14 ms motor slew lag
static constexpr float ALPHA_M = 0.133122f;       // 1 - exp(-0.002/0.014)
static constexpr float RHO_AIR = 1.225f;          // kg/m^3
static constexpr float CD_A = 0.085f;             // m^2 effective drag area

// Irreversible Ratchet 1: Vortex Ring State (VRS)
static constexpr float VRS_VDOWN_TRIG = 4.2f;     // m/s descent trigger
static constexpr float VRS_THRUST_MULT = 0.35f;   // 65% thrust loss while active
static constexpr float VRS_CLEAR_LAT = 2.0f;      // m/s lateral speed to shed vortex
static constexpr float VRS_CLEAR_VDOWN = 2.5f;    // m/s descent speed to clear

// Irreversible Ratchet 2: Brownout Cliff
static constexpr float BROWNOUT_I_THRESH = 95.0f; // A
static constexpr float BROWNOUT_ACCUM_MAX = 0.800f; // s sustained > 95 A -> reboot

// Battery Amp-Hour Clock (hovering safely forever dies!)
static constexpr float BATTERY_AS_BUDGET = 620.0f; // A*s usable budget
static constexpr float EPISODE_T_MAX = 26.0f;      // s (13,000 ticks at 500 Hz)
static constexpr int   MAX_TICKS = 13000;

static constexpr float Z_MIN_FLOOR = 0.0f;
static constexpr float Z_MAX_CEIL = 22.0f;
static constexpr float Z_CRUISE = 8.0f;

// Blindfold Sensors
static constexpr int   LIDAR_RAYS = 16;           // 16 rays across 240 deg forward arc
static constexpr float LIDAR_HALF_ARC = (120.0f * PI / 180.0f);
static constexpr float LIDAR_MAX_RANGE = 12.0f;   // m
static constexpr int   LIDAR_DELAY_TICKS = 5;     // 9 ms = 5-tick ring buffer delay
static constexpr int   IMU_DIV = 4;               // ~120 Hz IMU + optical flow (every 4 ticks)

// Polar Cellular Homeostat Dimensions
static constexpr int POLAR_S = 16;                // 16 compass-aligned ego-centric sectors
static constexpr int POLAR_R = 8;                 // 8 radial bins (fine near 0.18 m suction cliff)
static constexpr int POLAR_C = 6;                 // 6 channels
static constexpr int POLAR_STATE_FLOATS = POLAR_C * POLAR_R * POLAR_S; // 768 floats = 3,072 B
static constexpr int CELL_TICKS_PER_STEP = 4;     // 4 contractive ticks per 500 Hz step
static constexpr int N_PARAMS = 312;              // 312 floats = 1,248 B (< 1.6 KB)

static constexpr float RAD_EDGES[POLAR_R] = {
    0.18f, 0.45f, 0.90f, 1.80f, 3.00f, 5.20f, 8.20f, 12.00f
};

struct TrigLUT {
    float c[POLAR_S], s[POLAR_S];
    TrigLUT() {
        for (int i = 0; i < POLAR_S; ++i) {
            float a = i * (TWO_PI / POLAR_S);
            c[i] = std::cos(a);
            s[i] = std::sin(a);
        }
    }
};
static const TrigLUT TRIG;

static inline float fclamp(float x, float lo, float hi) {
    return x < lo ? lo : (x > hi ? hi : x);
}

// Zero-division strictly monotone contractive cubic soft-clip in [-1, 1]
static inline float fast_tanh_c(float x) {
    float xc = fclamp(x, -1.5f, 1.5f);
    return xc * (1.0f - 0.148148f * xc * xc);
}

static inline float fast_sigmoid(float x) {
    return 0.5f + 0.5f * fast_tanh_c(0.5f * x);
}

static inline float wrap_angle(float a) {
    if (a > PI) a -= TWO_PI;
    if (a < -PI) a += TWO_PI;
    if (a > PI || a < -PI) a = std::remainder(a, TWO_PI);
    return a;
}

// Superlinear current draw: hover (u=1.0) = 22.0 A, max 3.4g (u=3.4) = 117.9 A
// Matches 2 + 20 * u^1.436 within < 0.6 A using only sqrt + multiply.
static inline float thrust_to_current(float a_mag) {
    float u = a_mag * INV_G;
    if (u <= 0.0f) return 2.0f;
    return 2.0f + 20.0f * (0.165f * u + 0.835f * u * std::sqrt(u));
}

// --- Urban Canyon Geometry & Divergence-Free Corner Shear ---
struct AABB { float x0, y0, x1, y1, z_roof; };
struct ShearVortex {
    float cx, cy, sigma, speed_peak, dir_sign, shear_angle, shear_amp, vz_amp;
    float ca, sa, inv2s2, amp_psi;
};
struct Canyon {
    int id = 0, archetype = 0;
    float start_x = 0.0f, start_y = 0.0f, start_z = Z_CRUISE;
    float bearing_ang = 0.0f, goal_dist = 32.0f, y_bound = 20.0f;
    std::vector<AABB> blocks;
    std::vector<ShearVortex> vortices;
    uint32_t sensor_seed = 1;
    std::string label;
};

static inline float aabb_dist_norm(const AABB& b, float x, float y, float z, float& nx, float& ny) {
    if (z > b.z_roof) { nx = 0.0f; ny = 0.0f; return 1e6f; }
    float cx = fclamp(x, b.x0, b.x1);
    float cy = fclamp(y, b.y0, b.y1);
    float dx = x - cx, dy = y - cy;
    float d2 = dx * dx + dy * dy;
    if (d2 > 1e-10f) {
        float inv = 1.0f / std::sqrt(d2);
        nx = dx * inv; ny = dy * inv;
        return d2 * inv;
    }
    float dl = x - b.x0, dr = b.x1 - x, db = y - b.y0, dt = b.y1 - y;
    float m = std::min(std::min(dl, dr), std::min(db, dt));
    if (m == dl) { nx = -1.0f; ny = 0.0f; }
    else if (m == dr) { nx = 1.0f; ny = 0.0f; }
    else if (m == db) { nx = 0.0f; ny = -1.0f; }
    else { nx = 0.0f; ny = 1.0f; }
    return -m;
}

static inline float nearest_wall(const Canyon& c, float x, float y, float z, float& nx, float& ny) {
    float best = 1e6f, bnx = 0.0f, bny = 0.0f;
    for (const auto& b : c.blocks) {
        float lx, ly;
        float d = aabb_dist_norm(b, x, y, z, lx, ly);
        if (d < best) { best = d; bnx = lx; bny = ly; }
    }
    float d_top = c.y_bound - y;
    if (d_top < best) { best = d_top; bnx = 0.0f; bny = -1.0f; }
    float d_bot = y + c.y_bound;
    if (d_bot < best) { best = d_bot; bnx = 0.0f; bny = 1.0f; }
    nx = bnx; ny = bny;
    return best - AIRFRAME_R;
}

static inline float ray_aabb_2d(float ox, float oy, float dx, float dy, const AABB& b, float max_r) {
    float tmin = 0.0f, tmax = max_r;
    if (std::fabs(dx) < 1e-7f) {
        if (ox < b.x0 || ox > b.x1) return max_r;
    } else {
        float inv = 1.0f / dx;
        float t1 = (b.x0 - ox) * inv, t2 = (b.x1 - ox) * inv;
        if (t1 > t2) std::swap(t1, t2);
        if (t1 > tmin) tmin = t1;
        if (t2 < tmax) tmax = t2;
        if (tmin > tmax) return max_r;
    }
    if (std::fabs(dy) < 1e-7f) {
        if (oy < b.y0 || oy > b.y1) return max_r;
    } else {
        float inv = 1.0f / dy;
        float t1 = (b.y0 - oy) * inv, t2 = (b.y1 - oy) * inv;
        if (t1 > t2) std::swap(t1, t2);
        if (t1 > tmin) tmin = t1;
        if (t2 < tmax) tmax = t2;
        if (tmin > tmax) return max_r;
    }
    return tmin >= 0.0f ? tmin : max_r;
}

static inline float cast_lidar_ray_dir(const Canyon& c, float ox, float oy, float oz, float dx, float dy) {
    float best = LIDAR_MAX_RANGE + AIRFRAME_R;
    for (const auto& b : c.blocks) {
        if (oz > b.z_roof) continue;
        float t = ray_aabb_2d(ox, oy, dx, dy, b, best);
        if (t < best) best = t;
    }
    if (dy > 1e-6f) {
        float t = (c.y_bound - oy) / dy;
        if (t >= 0.0f && t < best) best = t;
    } else if (dy < -1e-6f) {
        float t = (-c.y_bound - oy) / dy;
        if (t >= 0.0f && t < best) best = t;
    }
    float clear = best - AIRFRAME_R;
    if (clear < 0.0f) return 0.0f;
    if (clear >= LIDAR_MAX_RANGE) return LIDAR_MAX_RANGE;
    // 5 cm quantization for < 3 m, 20 cm for >= 3 m
    if (clear < 3.0f) return std::floor(clear * 20.0f + 0.5f) * 0.05f;
    return std::floor(clear * 5.0f + 0.5f) * 0.20f;
}

// Divergence-free curling corner shear gust field (flips 90 deg across < 0.5 m!)
static inline void sample_wind(const Canyon& c, float x, float y, float z, float t,
                               float& wx, float& wy, float& wz) {
    wx = 0.0f; wy = 0.0f; wz = 0.0f;
    float z_env = fclamp(z * 0.4f, 0.0f, 1.0f) * fclamp((Z_MAX_CEIL - z) * 0.4f, 0.0f, 1.0f);
    for (const auto& v : c.vortices) {
        float rx = x - v.cx, ry = y - v.cy;
        float r2 = rx * rx + ry * ry;
        float arg = r2 * v.inv2s2;
        if (arg > 8.5f) continue;

        float g = std::exp(-arg);
        float breath = 0.85f + 0.15f * std::sin(1.7f * t + v.cx * 0.4f);
        float fac = v.amp_psi * g * breath;

        float s_perp = -rx * v.sa + ry * v.ca;
        // Sharp 90-degree shear flip layer over < 0.5 m (L_shear = 0.22 m)
        float u_f = fclamp(s_perp * 2.27f, -1.5f, 1.5f);
        float flip = u_f * (1.0f - 0.148148f * u_f * u_f);

        float vx_sw = -ry * fac;
        float vy_sw =  rx * fac;
        float j_env = g * breath * v.shear_amp;
        float jx = j_env * (flip * v.ca + (1.0f - flip * flip) * (-v.sa));
        float jy = j_env * (flip * v.sa + (1.0f - flip * flip) * ( v.ca));

        float tx = vx_sw + 0.45f * jx;
        float ty = vy_sw + 0.45f * jy;
        float m2 = tx * tx + ty * ty;
        float pk2 = v.speed_peak * v.speed_peak;
        if (m2 > pk2) {
            float sc = v.speed_peak / std::sqrt(m2);
            tx *= sc; ty *= sc;
        }
        wx += tx; wy += ty;
        wz += v.vz_amp * g * (s_perp >= 0.0f ? -1.0f : 1.0f);
    }
    wx *= z_env; wy *= z_env; wz *= z_env;
}

static inline ShearVortex make_vortex(float cx, float cy, float sigma, float speed_peak,
                                      float dir_sign, float shear_angle, float shear_amp, float vz_amp) {
    ShearVortex v;
    v.cx = cx; v.cy = cy; v.sigma = sigma; v.speed_peak = speed_peak;
    v.dir_sign = dir_sign; v.shear_angle = shear_angle; v.shear_amp = shear_amp; v.vz_amp = vz_amp;
    v.ca = std::cos(shear_angle); v.sa = std::sin(shear_angle);
    v.inv2s2 = 1.0f / (2.0f * sigma * sigma);
    v.amp_psi = (speed_peak * dir_sign * 1.6487213f) / sigma;
    return v;
}

// --- Scenario Generators (disjoint seeds: train 1000..3999 vs test 900000..929999) ---
static Canyon make_u_trap_canyon(int id, uint32_t seed) {
    std::mt19937 rng(seed);
    std::uniform_real_distribution<float> u(0.0f, 1.0f);
    Canyon c;
    c.id = id; c.archetype = 0; c.label = "U-Trap Cul-de-Sac";
    c.sensor_seed = seed ^ 0x9E3779B9u;
    c.bearing_ang = (u(rng) - 0.5f) * 0.24f;
    c.goal_dist = 29.0f + u(rng) * 4.0f;
    c.y_bound = 20.0f;

    float yc = (u(rng) - 0.5f) * 2.2f;
    float hw = 2.4f + u(rng) * 1.2f;
    float depth = 5.0f + u(rng) * 2.8f;
    float back_x = 13.0f + u(rng) * 2.4f;
    float arm_x0 = back_x - depth;
    float thick = 1.5f;

    c.blocks.push_back({back_x, yc - hw - thick, back_x + 3.0f, yc + hw + thick, 32.0f});
    c.blocks.push_back({arm_x0, yc + hw, back_x, yc + hw + thick, 32.0f});
    c.blocks.push_back({arm_x0, yc - hw - thick, back_x, yc - hw, 32.0f});

    float gap_l = 2.4f + u(rng) * 1.3f;
    float gap_r = 2.4f + u(rng) * 1.3f;
    c.blocks.push_back({arm_x0 + 0.8f, yc + hw + thick + gap_l, back_x + 4.2f, yc + hw + thick + gap_l + 6.0f, 34.0f});
    c.blocks.push_back({arm_x0 + 0.8f, yc - hw - thick - gap_r - 6.0f, back_x + 4.2f, yc - hw - thick - gap_r, 34.0f});

    float off_d = (u(rng) > 0.5f ? 1.0f : -1.0f) * (2.0f + u(rng) * 2.2f);
    c.blocks.push_back({back_x + 8.5f, off_d - 2.4f, back_x + 11.8f, off_d + 2.4f, 28.0f});

    float s1 = 18.0f + u(rng) * 10.0f;
    float s2 = 16.0f + u(rng) * 12.0f;
    float sign = (u(rng) > 0.5f) ? 1.0f : -1.0f;
    c.vortices.push_back(make_vortex(arm_x0 - 0.5f, yc + hw + thick + 0.6f, 2.3f, s1, sign, 0.4f, 12.0f, 3.0f));
    c.vortices.push_back(make_vortex(back_x + 4.0f, yc - hw - thick - 0.6f, 2.4f, s2, -sign, -0.3f, 11.0f, 2.6f));
    return c;
}

static Canyon make_shear_alley_canyon(int id, uint32_t seed) {
    std::mt19937 rng(seed);
    std::uniform_real_distribution<float> u(0.0f, 1.0f);
    Canyon c;
    c.id = id; c.archetype = 1; c.label = "28 m/s Corner Shear Alley";
    c.sensor_seed = seed ^ 0xA5A55A5Au;
    c.bearing_ang = (u(rng) - 0.5f) * 0.22f;
    c.goal_dist = 30.0f + u(rng) * 3.0f;
    c.y_bound = 18.0f;

    float alley_w = 1.85f + u(rng) * 0.85f;
    float ay = (u(rng) - 0.5f) * 1.8f;
    float x1 = 7.5f + u(rng) * 2.0f;
    float len1 = 7.0f + u(rng) * 2.8f;
    c.blocks.push_back({x1, ay + alley_w * 0.5f, x1 + len1, ay + alley_w * 0.5f + 7.5f, 36.0f});
    c.blocks.push_back({x1, ay - alley_w * 0.5f - 7.5f, x1 + len1, ay - alley_w * 0.5f, 36.0f});

    float shift = (u(rng) > 0.5f ? 1.0f : -1.0f) * (2.4f + u(rng) * 1.4f);
    float x2 = x1 + len1 + 5.2f;
    float aw2 = 2.0f + u(rng) * 0.9f;
    c.blocks.push_back({x2, ay + shift + aw2 * 0.5f, x2 + 6.0f, ay + shift + aw2 * 0.5f + 7.5f, 32.0f});
    c.blocks.push_back({x2, ay + shift - aw2 * 0.5f - 7.5f, x2 + 6.0f, ay + shift - aw2 * 0.5f, 32.0f});

    float s_main = 24.0f + u(rng) * 4.0f;
    float sign = (u(rng) > 0.5f) ? 1.0f : -1.0f;
    c.vortices.push_back(make_vortex(x1 - 0.6f, ay + 0.2f * shift, 2.5f, s_main, sign, 0.78f * sign, 16.0f, 3.8f));
    c.vortices.push_back(make_vortex(x1 + len1 + 1.8f, ay + 0.5f * shift, 2.6f, 22.0f + u(rng) * 6.0f, -sign, -0.6f * sign, 15.0f, 3.4f));
    c.vortices.push_back(make_vortex(x2 + 6.5f, ay + shift, 2.2f, 18.0f + u(rng) * 8.0f, sign, 0.2f, 11.0f, 2.4f));
    return c;
}

static Canyon make_dense_city_canyon(int id, uint32_t seed) {
    std::mt19937 rng(seed);
    std::uniform_real_distribution<float> u(0.0f, 1.0f);
    Canyon c;
    c.id = id; c.archetype = 2; c.label = "Dense City Blocks";
    c.sensor_seed = seed ^ 0x51F7C3D1u;
    c.bearing_ang = (u(rng) - 0.5f) * 0.26f;
    c.goal_dist = 31.0f + u(rng) * 4.0f;
    c.y_bound = 20.0f;

    float x = 7.2f + u(rng) * 1.5f;
    for (int col = 0; col < 3; ++col) {
        float w = 3.0f + u(rng) * 2.0f;
        float gap_y = (u(rng) - 0.5f) * 5.8f;
        float gap_h = 2.1f + u(rng) * 1.3f;
        float gap2_y = gap_y + ((gap_y > 0.0f) ? -1.0f : 1.0f) * (5.6f + u(rng) * 2.0f);
        float gap2_h = 1.9f + u(rng) * 1.2f;

        float ylo = std::min(gap_y, gap2_y), hlo = (gap_y < gap2_y) ? gap_h : gap2_h;
        float yhi = std::max(gap_y, gap2_y), hhi = (gap_y < gap2_y) ? gap2_h : gap_h;
        float roof = 26.0f + u(rng) * 10.0f;
        c.blocks.push_back({x, -18.0f, x + w, ylo - hlo * 0.5f, roof});
        if (yhi - hhi * 0.5f > ylo + hlo * 0.5f + 1.2f)
            c.blocks.push_back({x, ylo + hlo * 0.5f, x + w, yhi - hhi * 0.5f, roof});
        c.blocks.push_back({x, yhi + hhi * 0.5f, x + w, 18.0f, roof});

        float sp = 16.0f + u(rng) * 12.0f;
        float sign = ((col & 1) ? -1.0f : 1.0f) * (u(rng) > 0.5f ? 1.0f : -1.0f);
        c.vortices.push_back(make_vortex(x - 0.4f, gap_y, 2.3f, sp, sign, (u(rng) - 0.5f) * 1.6f, 13.0f, 3.0f));
        x += w + 4.8f + u(rng) * 2.2f;
    }
    return c;
}

static Canyon make_canyon(int id, int arch, uint32_t seed) {
    if (arch == 0) return make_u_trap_canyon(id, seed);
    if (arch == 1) return make_shear_alley_canyon(id, seed);
    return make_dense_city_canyon(id, seed);
}

// --- Blindfold Sensor Packet (identical for all controllers) ---
struct SensorPacket {
    float lidar_clear[LIDAR_RAYS];
    float lidar_ang[LIDAR_RAYS];
    float lidar_cos[LIDAR_RAYS];
    float lidar_sin[LIDAR_RAYS];
    float vx, vy, vz;
    float ax_aero, ay_aero, az_aero;
    float yaw;
    float z_alt;
    float current_a;
    float brownout_accum;
    bool  vrs_active;
    float bear_x, bear_y;
};

// --- CORE FOCUS: STRICT NO-TREE CONTINUOUS POLAR HOMEOSTAT ---
struct PolarHomeostatState {
    alignas(32) float f[POLAR_C][POLAR_R][POLAR_S]; // 768 floats = 3,072 B persistent live tissue state
    float lat_latch;                    // chiral U-trap escape symmetry latch
    float stuck_mem;                    // dead-end stall memory
    float prev_fwd_blk;                 // hysteresis memory of front blockage

    void reset() {
        for (int c = 0; c < POLAR_C; ++c)
            for (int r = 0; r < POLAR_R; ++r)
                for (int s = 0; s < POLAR_S; ++s)
                    f[c][r][s] = (c == 3) ? 0.35f : 0.0f;
        lat_latch = 1.0f;
        stuck_mem = 0.0f;
        prev_fwd_blk = 0.0f;
    }
};

struct PolarGenome {
    float p[N_PARAMS];

    void init_prior() {
        std::fill(p, p + N_PARAMS, 0.0f);
        // 0..5: diff_in, 6..11: diff_out, 12..17: diff_ang, 18..23: diff_curl
        p[0] = 0.42f; p[1] = 0.10f; p[2] = 0.35f; p[3] = 0.22f; p[4] = 0.24f; p[5] = 0.18f;
        p[6] = 0.14f; p[7] = 0.05f; p[8] = 0.16f; p[9] = 0.44f; p[10] = 0.10f; p[11] = 0.22f;
        p[12] = 0.38f; p[13] = 0.08f; p[14] = 0.28f; p[15] = 0.42f; p[16] = 0.18f; p[17] = 0.28f;
        p[18] = 0.04f; p[19] = 0.00f; p[20] = 0.18f; p[21] = 0.04f; p[22] = 0.00f; p[23] = 0.24f;
        // 24..29: decay logits (sigmoid -> [0.5, 0.995])
        p[24] = 1.6f; p[25] = 3.2f; p[26] = 1.2f; p[27] = 1.9f; p[28] = 1.4f; p[29] = 2.6f;
        // 30..65: cross-channel reaction rxn_W[out][in]
        p[30 + 0 * 6 + 1] = 0.32f;
        p[30 + 3 * 6 + 0] = -0.78f;
        p[30 + 3 * 6 + 1] = -0.58f;
        p[30 + 3 * 6 + 2] = -0.32f;
        p[30 + 5 * 6 + 0] = 0.28f;
        p[30 + 5 * 6 + 2] = 0.30f;
        // 72..119: rad_gain[r][c]
        for (int r = 0; r < POLAR_R; ++r) {
            float near = (POLAR_R - r) / float(POLAR_R);
            p[72 + r * 6 + 0] = 0.30f * near;
            p[72 + r * 6 + 3] = 0.22f * (1.0f - near);
        }
        // 120..135: boundary injection weights
        p[120] = 1.05f; // wall hit
        p[121] = 1.95f; // suction cliff spike (< 0.18 m)
        p[122] = 0.65f; // memory write rate
        p[123] = 0.04f; // shear mag
        p[124] = 0.05f; // shear aligned
        p[125] = 0.45f; // brownout stress
        p[126] = 0.55f; // VRS stress
        p[127] = 1.15f; // bearing gravity
        p[128] = 1.00f; // open-ray escape seed
        p[129] = 0.35f; // blind decay
        // 178..193: radial pooling (near & far)
        p[178] = 1.50f; p[179] = 1.25f; p[180] = 0.90f; p[181] = 0.55f;
        p[182] = 0.30f; p[183] = 0.15f; p[184] = 0.06f; p[185] = 0.03f;
        p[186] = 0.04f; p[187] = 0.12f; p[188] = 0.28f; p[189] = 0.58f;
        p[190] = 0.88f; p[191] = 1.08f; p[192] = 1.20f; p[193] = 1.25f;
        // 194..217: readout weights
        p[194] = -1.45f; p[195] = -0.65f; p[196] = -0.35f; p[197] = 0.40f; p[198] = -0.25f; p[199] = -0.10f;
        p[200] = -0.45f; p[201] = -0.55f; p[202] = -0.20f; p[203] = 1.45f; p[204] = -0.15f; p[205] = 0.35f;
        p[206] = 0.40f;  p[207] = 0.25f;  p[208] = 0.32f;  p[209] = 0.22f; p[210] = 0.08f;  p[211] = 0.85f;
        p[212] = -0.65f; p[213] = -0.55f; p[214] = -0.20f; p[215] = 1.15f; p[216] = -0.20f; p[217] = 0.25f;
        for (int r = 0; r < POLAR_R; ++r) {
            p[218 + r] = 0.15f * (POLAR_R - r) / float(POLAR_R);
            p[226 + r] = 0.30f + 0.70f * (r / float(POLAR_R));
            p[234 + r] = 0.20f + 0.80f * (r / float(POLAR_R));
        }
        // 242..265: direct continuous control readout gains
        p[242] = 5.4f;  // bearing pull speed
        p[243] = 3.1f;  // velocity damping kv
        p[244] = 5.6f;  // cruise speed cap
        p[245] = 0.22f; // shear yield (compliance reduces brownout spikes!)
        p[246] = 0.24f; // shear perpendicular glide
        p[247] = 14.5f; // suction cliff reflex repulsion
        p[248] = 3.2f;  // close-wall approach brake
        p[249] = 4.6f;  // U-trap back-out velocity
        p[250] = 5.8f;  // lateral percolation swirl velocity
        p[251] = 0.55f; // brownout current softener
        p[252] = 5.8f;  // z kp
        p[253] = 4.4f;  // z kd
        p[254] = 9.0f;  // VRS lateral pitch escape
        p[255] = 3.6f;  // escape-cone flow gain
        p[256] = 3.4f;  // polar field readout global scale
        p[257] = 0.44f; // contractive cellular tick alpha [0.15, 0.65]
        p[258] = 0.55f; // tangential vs radial field balance
        p[259] = 0.90f; // stalled dead-end memory boost
        p[260] = 3.2f;  // narrow-alley cautious speed cap
        p[261] = 0.85f; // bearing suppression when trapped in dead-end
        p[262] = 0.30f; // z wind-downdraft cushion
        p[263] = 1.35f; // near-wall sharpness
        p[264] = 2.00f; // escape weighting sharpness
        p[265] = 0.70f; // swirl persistence weight
    }
};

// Core standalone controller step — ZERO trees, ZERO rollouts, ZERO divisions in inner loop!
static void polar_homeostat_step(const PolarGenome& g, PolarHomeostatState& st,
                                 const SensorPacket& sp,
                                 float& out_ax, float& out_ay, float& out_az,
                                 int& out_escape_vectors) {
    const float* p = g.p;

    // 1. Map delayed 240 deg LiDAR rays into 16 world-aligned compass sectors
    float sec_clear[POLAR_S];
    bool  sec_seen[POLAR_S];
    for (int s = 0; s < POLAR_S; ++s) { sec_clear[s] = LIDAR_MAX_RANGE; sec_seen[s] = false; }
    for (int i = 0; i < LIDAR_RAYS; ++i) {
        float ang = sp.lidar_ang[i];
        if (ang < 0.0f) ang += TWO_PI;
        else if (ang >= TWO_PI) ang -= TWO_PI;
        int s = static_cast<int>(ang * (POLAR_S / TWO_PI) + 0.5f) & 15;
        if (!sec_seen[s] || sp.lidar_clear[i] < sec_clear[s]) {
            sec_clear[s] = sp.lidar_clear[i];
            sec_seen[s] = true;
        }
    }
    for (int s = 0; s < POLAR_S; ++s) {
        if (!sec_seen[s]) {
            float dy = wrap_angle(s * (TWO_PI / POLAR_S) - sp.yaw);
            if (std::fabs(dy) <= LIDAR_HALF_ARC + 0.05f) {
                int sl = (s + 15) & 15, sr = (s + 1) & 15;
                if (sec_seen[sl] && sec_seen[sr]) { sec_clear[s] = 0.5f * (sec_clear[sl] + sec_clear[sr]); sec_seen[s] = true; }
                else if (sec_seen[sl]) { sec_clear[s] = sec_clear[sl]; sec_seen[s] = true; }
                else if (sec_seen[sr]) { sec_clear[s] = sec_clear[sr]; sec_seen[s] = true; }
            }
        }
    }

    // 2. Boundary injection into 16 x 8 x 6 polar ring
    const float aero_mag = std::sqrt(sp.ax_aero * sp.ax_aero + sp.ay_aero * sp.ay_aero);
    const float inv_aero = (aero_mag > 1e-3f) ? (1.0f / aero_mag) : 0.0f;
    const float aero_nx = sp.ax_aero * inv_aero;
    const float aero_ny = sp.ay_aero * inv_aero;
    const float speed_lat = std::sqrt(sp.vx * sp.vx + sp.vy * sp.vy);
    const float brown_ratio = fclamp(sp.brownout_accum * (1.0f / BROWNOUT_ACCUM_MAX), 0.0f, 1.5f);
    const float i_ratio = fclamp((sp.current_a - 65.0f) * 0.025f, 0.0f, 1.5f);
    const float vrs_ratio = sp.vrs_active ? 1.0f : fclamp((-sp.vz - 2.5f) * 0.45f, 0.0f, 1.0f);
    const float stress_scalar = fclamp(p[125] * (0.5f * brown_ratio + 0.5f * i_ratio) + p[126] * vrs_ratio, 0.0f, 2.0f);

    const float w_wall = p[120], w_suct = p[121], w_mem = p[122];
    const float w_shm = p[123], w_shd = p[124], w_bear = p[127], w_open = p[128], w_blind = p[129];
    const float sharp_wall = fclamp(std::fabs(p[263]), 0.4f, 4.0f);
    const float mem_up_rate = fclamp(0.18f * std::fabs(w_mem), 0.05f, 0.45f);
    const float blind_decay = 0.996f - 0.01f * fclamp(w_blind, 0.0f, 1.0f);

    const float stall_now = (speed_lat < 1.25f) ? 1.0f : 0.0f;
    st.stuck_mem = fclamp(0.995f * st.stuck_mem + 0.005f * stall_now, 0.0f, 1.0f);

    float sec_open[POLAR_S];
    float fwd_blk_num = 0.0f, fwd_blk_den = 1e-4f;
    float lat_blk_l = 0.0f, lat_blk_r = 0.0f;
    int escape_vectors = 0;
    const float inv_range = 1.0f / (LIDAR_MAX_RANGE - SUCTION_BAND);

    for (int s = 0; s < POLAR_S; ++s) {
        const float cs = TRIG.c[s], sn = TRIG.s[s];
        const float bear_dot = cs * sp.bear_x + sn * sp.bear_y;
        const float bear_perp = cs * (-sp.bear_y) + sn * sp.bear_x;
        const float aero_dot = cs * aero_nx + sn * aero_ny;
        const float cl = sec_clear[s];
        const bool seen = sec_seen[s];

        const float open_f = seen ? fclamp((cl - SUCTION_BAND) * inv_range, 0.0f, 1.0f)
                                  : fclamp(0.65f - 0.55f * st.f[1][2][s], 0.0f, 1.0f);
        sec_open[s] = open_f;
        if (seen && cl > 1.05f) ++escape_vectors;

        // Focused forward dead-end blockage detector (allows threading open narrow alleys!)
        if (bear_dot > 0.65f) {
            float w = bear_dot * bear_dot;
            float blk = seen ? fclamp((3.8f - cl) * 0.30f, 0.0f, 1.0f) : st.f[1][3][s];
            fwd_blk_num += w * blk;
            fwd_blk_den += w;
        }
        if (bear_perp > 0.50f && seen && cl < 3.4f) lat_blk_l += (3.4f - cl) * 0.294f;
        if (bear_perp < -0.50f && seen && cl < 3.4f) lat_blk_r += (3.4f - cl) * 0.294f;

        const float sh_base = w_shm * aero_mag + (aero_dot > 0.0f ? w_shd * aero_dot * aero_mag : 0.0f);
        const float esc_base = w_open * open_f + w_bear * std::max(0.0f, bear_dot + 0.15f);
        const float stress_s = stress_scalar * (1.0f - 0.4f * open_f);

        for (int r = 0; r < POLAR_R; ++r) {
            if (seen) {
                const float eh = RAD_EDGES[r];
                const float el = (r == 0) ? 0.0f : RAD_EDGES[r - 1];
                float hit = 0.0f;
                if (cl <= eh) {
                    const float inv_eh = 1.0f / eh;
                    hit = fclamp(w_wall * (0.45f + 0.85f * (1.0f - cl * inv_eh)), 0.0f, 2.5f);
                    if (cl < 0.30f && r <= 1) {
                        float snorm = (0.30f - cl) * 3.3333f;
                        hit += w_suct * snorm * snorm;
                    }
                    if (cl >= el) hit += 0.65f * sharp_wall;
                }
                st.f[0][r][s] = 0.55f * st.f[0][r][s] + 0.45f * (hit > 2.5f ? 2.5f : hit);
                const float occ_t = (cl <= eh) ? 1.0f : 0.0f;
                const float mr = (occ_t > st.f[1][r][s]) ? mem_up_rate : 0.014f;
                st.f[1][r][s] += mr * (occ_t - st.f[1][r][s]);
            } else {
                st.f[0][r][s] *= blind_decay;
                st.f[1][r][s] *= 0.9992f;
            }
            const float sh = fclamp(p[226 + r] * sh_base, 0.0f, 2.5f);
            const float es = fclamp(p[234 + r] * esc_base, 0.0f, 2.5f);
            st.f[2][r][s] = 0.86f * st.f[2][r][s] + 0.14f * sh;
            st.f[3][r][s] = 0.88f * st.f[3][r][s] + 0.12f * es;
            st.f[4][r][s] = 0.90f * st.f[4][r][s] + 0.10f * stress_s;
        }
    }

    // 3. EXACTLY 4 contractive polar-ring cellular ticks (zero divisions, zero libm, padded SIMD rows!)
    const float alpha_cell = fclamp(std::fabs(p[257]), 0.15f, 0.65f);
    float d_in[POLAR_C], d_out[POLAR_C], d_ang[POLAR_C], d_curl[POLAR_C], ret[POLAR_C];
    for (int c = 0; c < POLAR_C; ++c) {
        d_in[c]   = fclamp(p[0 + c],  -0.25f, 0.65f);
        d_out[c]  = fclamp(p[6 + c],  -0.25f, 0.65f);
        d_ang[c]  = fclamp(p[12 + c], -0.20f, 0.65f);
        d_curl[c] = fclamp(p[18 + c], -0.45f, 0.45f);
        ret[c]    = 0.50f + 0.495f * fast_sigmoid(p[24 + c]);
    }
    const float stall_boost = 0.02f * st.stuck_mem * fclamp(p[259], 0.0f, 1.5f);
    ret[1] = std::min(0.998f, ret[1] + stall_boost);
    ret[5] = std::min(0.998f, ret[5] + stall_boost);

    float buf_b[POLAR_C][POLAR_R][POLAR_S];
    float (*src)[POLAR_R][POLAR_S] = st.f;
    float (*dst_arr)[POLAR_R][POLAR_S] = buf_b;

    for (int ct = 0; ct < CELL_TICKS_PER_STEP; ++ct) {
        for (int c = 0; c < POLAR_C; ++c) {
            const float kin  = d_in[c], kout = d_out[c], kang = d_ang[c], kcrl = d_curl[c];
            const float rc_base = ret[c];
            const float rw0 = p[30 + c * 6 + 0], rw1 = p[30 + c * 6 + 1], rw2 = p[30 + c * 6 + 2];
            const float rw3 = p[30 + c * 6 + 3], rw4 = p[30 + c * 6 + 4], rw5 = p[30 + c * 6 + 5];
            const float rb  = p[66 + c];
            const float k_hl = 0.5f * kang - 0.5f * kcrl;
            const float k_hr = 0.5f * kang + 0.5f * kcrl;
            const float a_rxn = alpha_cell * 0.35f;

            for (int r = 0; r < POLAR_R; ++r) {
                const int r_in  = (r > 0) ? (r - 1) : 0;
                const int r_out = (r < POLAR_R - 1) ? (r + 1) : (POLAR_R - 1);
                const float rg = p[72 + r * 6 + c];
                const float k_in_r  = alpha_cell * kin  * (1.0f + 0.25f * fast_tanh_c(p[266 + r]));
                const float k_out_r = alpha_cell * kout * (1.0f + 0.25f * fast_tanh_c(p[274 + r]));
                const float k_a_hl  = alpha_cell * k_hl;
                const float k_a_hr  = alpha_cell * k_hr;
                const float k_a_ang = alpha_cell * kang;
                const float rc_eff  = fclamp(rc_base - 0.03f * p[218 + r], 0.45f, 0.996f) - k_in_r - k_out_r - k_a_ang;

                const float* row_cur = src[c][r];
                const float* row_in  = src[c][r_in];
                const float* row_out = src[c][r_out];
                // Padded 18-wide row removes modulo masking inside inner SIMD loop!
                float pad[POLAR_S + 2];
                pad[0] = row_cur[POLAR_S - 1];
                for (int s = 0; s < POLAR_S; ++s) pad[s + 1] = row_cur[s];
                pad[POLAR_S + 1] = row_cur[0];

                const float* s0 = src[0][r];
                const float* s1 = src[1][r];
                const float* s2 = src[2][r];
                const float* s3 = src[3][r];
                const float* s4 = src[4][r];
                const float* s5 = src[5][r];
                float* dst = dst_arr[c][r];

                for (int s = 0; s < POLAR_S; ++s) {
                    const float cur = pad[s + 1];
                    const float rxn_lin = rb + rw0 * s0[s] + rw1 * s1[s] + rw2 * s2[s]
                                        + rw3 * s3[s] + rw4 * s4[s] + rw5 * s5[s] + rg * cur;
                    const float xc = rxn_lin < -1.5f ? -1.5f : (rxn_lin > 1.5f ? 1.5f : rxn_lin);
                    const float rxn = xc * (1.0f - 0.148148f * xc * xc);
                    const float upd = rc_eff * cur
                                    + k_in_r * row_out[s] + k_out_r * row_in[s]
                                    + k_a_hl * pad[s] + k_a_hr * pad[s + 2]
                                    + a_rxn * rxn;
                    dst[s] = upd < -2.5f ? -2.5f : (upd > 2.5f ? 2.5f : upd);
                }
            }
        }
        std::swap(src, dst_arr);
    }

    // 4. Direct Continuous Polar Field Readout (0 trees, 0 spline tracking, 0 rollouts!)
    float fx = 0.0f, fy = 0.0f;
    float esc_wsum = 1e-4f, esc_fx = 0.0f, esc_fy = 0.0f;
    float best_side_l = 0.0f, best_side_r = 0.0f;
    const float fwd_blk_raw = fwd_blk_num / fwd_blk_den;
    // Hysteretic front blockage: activates sharply when inside a cul-de-sac or wall dead ahead
    st.prev_fwd_blk = 0.96f * st.prev_fwd_blk + 0.04f * fwd_blk_raw;
    const float fwd_blk = fclamp(0.55f * fwd_blk_raw + 0.45f * st.prev_fwd_blk, 0.0f, 1.0f);
    const float esc_sharp = fclamp(std::fabs(p[264]), 0.5f, 4.0f);

    for (int s = 0; s < POLAR_S; ++s) {
        const float cs = TRIG.c[s], sn = TRIG.s[s];
        const float tx = -sn, ty = cs;
        const float bear_dot = cs * sp.bear_x + sn * sp.bear_y;
        const float bear_perp = cs * (-sp.bear_y) + sn * sp.bear_x;

        float near_ch[POLAR_C] = {0}, far_ch[POLAR_C] = {0};
        for (int r = 0; r < POLAR_R; ++r) {
            const float wn = p[178 + r], wf = p[186 + r];
            for (int c = 0; c < POLAR_C; ++c) {
                const float v = st.f[c][r][s];
                near_ch[c] += wn * v;
                far_ch[c]  += wf * v;
            }
        }
        float gate_sum = p[172];
        for (int c = 0; c < POLAR_C; ++c)
            gate_sum += p[136 + c] * near_ch[c] + p[142 + c] * far_ch[c];
        const float gate = 0.65f + 0.35f * fast_tanh_c(gate_sum);

        float rf_near = 0.0f, rf_far = 0.0f, rf_tan = 0.0f, esc_logit = 0.0f;
        for (int c = 0; c < POLAR_C; ++c) {
            rf_near   += p[194 + c] * near_ch[c];
            rf_far    += p[200 + c] * far_ch[c];
            rf_tan    += p[206 + c] * (0.5f * near_ch[c] + 0.5f * far_ch[c]);
            esc_logit += p[212 + c] * far_ch[c];
        }

        // Fast division-free, exp-free softmax-like escape cone pooling
        const float u_esc = fclamp(esc_sharp * (esc_logit + 0.9f * sec_open[s] + 0.45f * bear_dot * (1.0f - fwd_blk)), -1.5f, 3.0f);
        const float ew = (u_esc > -1.0f) ? (1.0f + u_esc + 0.4f * u_esc * u_esc) : 0.05f;
        esc_wsum += ew;
        esc_fx += ew * cs;
        esc_fy += ew * sn;

        if (bear_perp > 0.30f) best_side_l += (far_ch[3] + 0.5f * sec_open[s]);
        else if (bear_perp < -0.30f) best_side_r += (far_ch[3] + 0.5f * sec_open[s]);

        const float rad_f = gate * (rf_near + rf_far);
        fx += rad_f * cs + p[258] * rf_tan * st.lat_latch * tx;
        fy += rad_f * sn + p[258] * rf_tan * st.lat_latch * ty;
    }

    // Persistent lateral symmetry-breaking latch for U-traps (commits around one arm!)
    const float side_diff = best_side_l - best_side_r;
    const float pocket_trap = (fwd_blk > 0.42f && lat_blk_l > 0.30f && lat_blk_r > 0.30f) ? 1.0f : 0.0f;
    if (fwd_blk > 0.35f && std::fabs(side_diff) > 0.25f) {
        const float tgt = (side_diff >= 0.0f) ? 1.0f : -1.0f;
        st.lat_latch = fclamp(st.lat_latch + 0.04f * tgt, -1.0f, 1.0f);
    } else if (fwd_blk < 0.12f) {
        st.lat_latch *= 0.994f;
    }
    if (std::fabs(st.lat_latch) < 0.15f) st.lat_latch = (side_diff >= 0.0f) ? 0.5f : -0.5f;

    // Reflexive wall-suction cliff shield from delayed 240 deg LiDAR (cached cos/sin!)
    float min_lidar = LIDAR_MAX_RANGE;
    float cw_fx = 0.0f, cw_fy = 0.0f;
    for (int i = 0; i < LIDAR_RAYS; ++i) {
        const float cl = sp.lidar_clear[i];
        if (cl < min_lidar) min_lidar = cl;
        if (cl < 1.35f) {
            const float pen = (1.35f - cl) * 0.74074f;
            const float boost = (cl < SUCTION_BAND + 0.22f) ? 2.6f : 1.0f;
            const float push = pen * pen * boost;
            cw_fx -= push * sp.lidar_cos[i];
            cw_fy -= push * sp.lidar_sin[i];
        }
    }

    const float sc_f = p[256] * (1.0f / POLAR_S);
    fx *= sc_f; fy *= sc_f;
    const float esc_nx = esc_fx / esc_wsum;
    const float esc_ny = esc_fy / esc_wsum;

    // Bearing gravity yields smoothly when blocked in a U-trap pocket
    const float bear_sup = fclamp(1.0f - p[261] * (0.75f * fwd_blk + 0.55f * pocket_trap), -0.45f, 1.0f);
    const float perp_x = -sp.bear_y * st.lat_latch;
    const float perp_y =  sp.bear_x * st.lat_latch;
    const float utrap_u = fclamp((fwd_blk - 0.30f) * 1.6f + 0.55f * pocket_trap, 0.0f, 1.0f);

    float tx_vel = p[242] * (sp.bear_x * bear_sup) + p[255] * esc_nx
                 + perp_x * (utrap_u * p[250]) - sp.bear_x * (pocket_trap * p[249]);
    float ty_vel = p[242] * (sp.bear_y * bear_sup) + p[255] * esc_ny
                 + perp_y * (utrap_u * p[250]) - sp.bear_y * (pocket_trap * p[249]);

    float speed_cap = fclamp(p[244], 2.5f, 7.2f);
    if (min_lidar < 1.15f) speed_cap = std::min(speed_cap, fclamp(p[260], 2.0f, 5.2f));
    if (escape_vectors == 0) speed_cap = std::min(speed_cap, 2.2f);
    const float tv_mag = std::sqrt(tx_vel * tx_vel + ty_vel * ty_vel);
    if (tv_mag > speed_cap) {
        const float sc = speed_cap / tv_mag;
        tx_vel *= sc; ty_vel *= sc;
    }

    // Aerodynamic shear yield & tangential glide (saves current vs 28 m/s curling gusts!)
    const float sy_x = p[245] * sp.ax_aero + p[246] * (-sp.ay_aero) * st.lat_latch;
    const float sy_y = p[245] * sp.ay_aero + p[246] * ( sp.ax_aero) * st.lat_latch;

    const float kv = fclamp(p[243], 0.8f, 5.5f);
    float ax_cmd = kv * (tx_vel - sp.vx) + fx + p[247] * cw_fx + sy_x;
    float ay_cmd = kv * (ty_vel - sp.vy) + fy + p[247] * cw_fy + sy_y;

    if (min_lidar < 0.72f) {
        const float cw_m = std::sqrt(cw_fx * cw_fx + cw_fy * cw_fy);
        if (cw_m > 1e-3f) {
            const float nx = cw_fx / cw_m, ny = cw_fy / cw_m;
            const float vn = sp.vx * nx + sp.vy * ny;
            if (vn < 0.0f) { ax_cmd -= p[248] * vn * nx; ay_cmd -= p[248] * vn * ny; }
        }
    }

    // VRS lateral pitch escape
    if (sp.vrs_active || sp.vz < -3.0f) {
        if (speed_lat < 2.2f) { ax_cmd += p[254] * esc_nx; ay_cmd += p[254] * esc_ny; }
    }

    // Altitude hold + gravity compensation + wind downdraft cushion
    float az_cmd = GRAVITY + p[252] * (Z_CRUISE - sp.z_alt) - p[253] * sp.vz - p[262] * sp.az_aero;
    if (sp.vz < -3.2f) az_cmd += 6.0f * (-sp.vz - 3.2f);
    az_cmd = fclamp(az_cmd, 2.5f, 24.0f);

    // Brownout Ratchet Guard (< 95 A cliff)
    const float tot_a = std::sqrt(ax_cmd * ax_cmd + ay_cmd * ay_cmd + az_cmd * az_cmd);
    const float brown_soft = fclamp(p[251], 0.0f, 1.0f);
    const float safe_cap = (sp.brownout_accum > 0.12f || sp.current_a > 85.0f)
                             ? (27.6f - 4.0f * brown_soft * brown_ratio)
                             : (A_MAX * 0.885f);
    if (tot_a > safe_cap && tot_a > 1e-4f) {
        const float az_keep = std::min(az_cmd, safe_cap * 0.72f);
        const float lat_max = std::sqrt(std::max(0.0f, safe_cap * safe_cap - az_keep * az_keep));
        const float lat_cur = std::sqrt(ax_cmd * ax_cmd + ay_cmd * ay_cmd);
        if (lat_cur > lat_max && lat_cur > 1e-4f) {
            const float sc = lat_max / lat_cur;
            ax_cmd *= sc; ay_cmd *= sc;
        }
        az_cmd = az_keep;
    }

    out_ax = ax_cmd; out_ay = ay_cmd; out_az = az_cmd;
    out_escape_vectors = escape_vectors;
}

// --- Baseline 2: Spline-PID-Tracker (fights gusts to hug straight centerline) ---
static void spline_pid_step(const SensorPacket& sp, float& out_ax, float& out_ay, float& out_az,
                            float& int_x, float& int_y) {
    float target_v = 4.8f, min_front = LIDAR_MAX_RANGE;
    float rep_x = 0.0f, rep_y = 0.0f;
    for (int i = 0; i < LIDAR_RAYS; ++i) {
        float ang_rel = wrap_angle(sp.lidar_ang[i] - sp.yaw);
        if (std::fabs(ang_rel) < 0.7f && sp.lidar_clear[i] < min_front) min_front = sp.lidar_clear[i];
        if (sp.lidar_clear[i] < 1.0f) {
            float push = (1.0f - sp.lidar_clear[i]) * 8.0f;
            rep_x -= push * sp.lidar_cos[i];
            rep_y -= push * sp.lidar_sin[i];
        }
    }
    if (min_front < 1.6f) target_v = 1.2f;
    float ex = target_v * sp.bear_x - sp.vx;
    float ey = target_v * sp.bear_y - sp.vy;
    int_x = fclamp(int_x + ex * DT, -1.5f, 1.5f);
    int_y = fclamp(int_y + ey * DT, -1.5f, 1.5f);
    out_ax = 4.6f * ex + 3.2f * int_x - 0.85f * sp.ax_aero + rep_x;
    out_ay = 4.6f * ey + 3.2f * int_y - 0.85f * sp.ay_aero + rep_y;
    out_az = GRAVITY + 6.0f * (Z_CRUISE - sp.z_alt) - 4.0f * sp.vz - 0.7f * sp.az_aero;
}

// --- Baseline 3: Memoryless-APF (zero persistent state, stalls inside U-traps!) ---
static void memoryless_apf_step(const SensorPacket& sp, float& out_ax, float& out_ay, float& out_az) {
    float fx = 8.5f * sp.bear_x, fy = 8.5f * sp.bear_y;
    for (int i = 0; i < LIDAR_RAYS; ++i) {
        float cl = std::max(0.08f, sp.lidar_clear[i]);
        if (cl < 4.5f) {
            float rep = std::min(22.0f, 4.2f * (1.0f / cl - 1.0f / 4.5f) / (cl * cl));
            fx -= rep * sp.lidar_cos[i];
            fy -= rep * sp.lidar_sin[i];
        }
    }
    out_ax = fx - 2.2f * sp.vx;
    out_ay = fy - 2.2f * sp.vy;
    out_az = GRAVITY + 5.0f * (Z_CRUISE - sp.z_alt) - 3.8f * sp.vz;
}

// --- Baseline 4: Rollout-MPPI-16 ---
// [OUTSIDE CORE FOCUS — AUXILIARY TRAJECTORY ROLLOUT YARDSTICK]
static void rollout_mppi16_step(const SensorPacket& sp, float& out_ax, float& out_ay, float& out_az,
                                uint32_t& rng_state) {
    float hx[LIDAR_RAYS], hy[LIDAR_RAYS];
    int nh = 0;
    for (int i = 0; i < LIDAR_RAYS; ++i) {
        if (sp.lidar_clear[i] < LIDAR_MAX_RANGE - 0.1f) {
            hx[nh] = sp.lidar_clear[i] * sp.lidar_cos[i];
            hy[nh] = sp.lidar_clear[i] * sp.lidar_sin[i];
            ++nh;
        }
    }
    auto lcg = [&]() -> float {
        rng_state = rng_state * 1664525u + 1013904223u;
        return (float(rng_state >> 8) * (1.0f / 16777216.0f)) * 2.0f - 1.0f;
    };
    static constexpr int K = 16, H = 10;
    static constexpr float HDT = 0.08f;
    float vx_t[K], vy_t[K], cost[K], min_cost = 1e9f;
    float bear_a = std::atan2(sp.bear_y, sp.bear_x);
    for (int k = 0; k < K; ++k) {
        float ang = (k < 12) ? (sp.yaw + (k - 5.5f) * 0.38f) : (bear_a + lcg() * 1.3f);
        float spd = (k & 1) ? 2.8f : 4.8f;
        vx_t[k] = spd * std::cos(ang) + 0.6f * lcg();
        vy_t[k] = spd * std::sin(ang) + 0.6f * lcg();
        float px = 0.0f, py = 0.0f, vx = sp.vx, vy = sp.vy, csum = 0.0f;
        for (int t = 0; t < H; ++t) {
            float ax = 3.0f * (vx_t[k] - vx) + 0.25f * sp.ax_aero;
            float ay = 3.0f * (vy_t[k] - vy) + 0.25f * sp.ay_aero;
            float am = std::sqrt(ax * ax + ay * ay);
            if (am > 24.0f) { float sc = 24.0f / am; ax *= sc; ay *= sc; }
            vx += ax * HDT; vy += ay * HDT;
            px += vx * HDT; py += vy * HDT;
            csum -= 2.8f * (px * sp.bear_x + py * sp.bear_y);
            float md2 = 100.0f;
            for (int i = 0; i < nh; ++i) {
                float dx = px - hx[i], dy = py - hy[i], d2 = dx * dx + dy * dy;
                if (d2 < md2) md2 = d2;
            }
            if (md2 < 0.20f) csum += 140.0f;
            else if (md2 < 1.25f) csum += 22.0f * (1.12f - std::sqrt(md2));
        }
        cost[k] = csum;
        if (csum < min_cost) min_cost = csum;
    }
    float wsum = 0.0f, wx = 0.0f, wy = 0.0f;
    for (int k = 0; k < K; ++k) {
        float w = std::exp(-(cost[k] - min_cost) * 0.16f);
        wsum += w; wx += w * vx_t[k]; wy += w * vy_t[k];
    }
    float inv = 1.0f / std::max(wsum, 1e-6f);
    out_ax = 3.2f * (wx * inv - sp.vx);
    out_ay = 3.2f * (wy * inv - sp.vy);
    out_az = GRAVITY + 5.5f * (Z_CRUISE - sp.z_alt) - 4.0f * sp.vz;
}

enum class ControllerKind { BCM = 0, PID = 1, APF = 2, MPPI = 3 };

struct ReplayFrame {
    float t, x, y, z, vx, vy, wx, wy, clearance, current_a, brown_accum;
    int vrs, escape_vec;
    float ax_cmd, ay_cmd;
};

struct EpisodeResult {
    bool success = false, collision = false, brownout = false, vrs_fail = false;
    bool battery_stall = false, suction_hit = false, vrs_triggered = false;
    float dist_downhill = 0.0f, max_downhill = 0.0f, mean_current = 0.0f;
    float total_as = 0.0f, sim_time = 0.0f, min_clearance = 99.0f;
    float reward = 0.0f;
    std::vector<ReplayFrame> replay;
};

static inline float box_muller(uint32_t& s) {
    s = s * 1664525u + 1013904223u;
    float u1 = std::max(1e-6f, float(s >> 8) * (1.0f / 16777216.0f));
    s = s * 1664525u + 1013904223u;
    float u2 = float(s >> 8) * (1.0f / 16777216.0f);
    return std::sqrt(-2.0f * std::log(u1)) * std::cos(TWO_PI * u2);
}

static EpisodeResult simulate_episode(const Canyon& c, ControllerKind kind,
                                      const PolarGenome* genome,
                                      bool record_replay = false, int replay_stride = 25,
                                      bool train_early_stop = false) {
    EpisodeResult res;
    float best_prog_t = 0.0f;
    float x = c.start_x, y = c.start_y, z = c.start_z;
    float vx = 0.0f, vy = 0.0f, vz = 0.0f;
    float ax_act = 0.0f, ay_act = 0.0f, az_act = GRAVITY;
    float yaw = c.bearing_ang;
    const float bear_x = std::cos(c.bearing_ang), bear_y = std::sin(c.bearing_ang);

    float brown_accum = 0.0f, total_as = 0.0f, vrs_time = 0.0f;
    bool vrs_active = false;

    float lb_c[LIDAR_DELAY_TICKS][LIDAR_RAYS];
    float lb_a[LIDAR_DELAY_TICKS][LIDAR_RAYS];
    float lb_cs[LIDAR_DELAY_TICKS][LIDAR_RAYS];
    float lb_sn[LIDAR_DELAY_TICKS][LIDAR_RAYS];
    for (int i = 0; i < LIDAR_RAYS; ++i) {
        float ang = yaw - LIDAR_HALF_ARC + (2.0f * LIDAR_HALF_ARC * i) / (LIDAR_RAYS - 1);
        float cs = std::cos(ang), sn = std::sin(ang);
        float cl = cast_lidar_ray_dir(c, x, y, z, cs, sn);
        for (int d = 0; d < LIDAR_DELAY_TICKS; ++d) {
            lb_c[d][i] = cl; lb_a[d][i] = ang; lb_cs[d][i] = cs; lb_sn[d][i] = sn;
        }
    }
    int buf_idx = 0;

    SensorPacket sp{};
    sp.yaw = yaw; sp.z_alt = z; sp.current_a = 22.0f; sp.bear_x = bear_x; sp.bear_y = bear_y;

    PolarHomeostatState pstate; pstate.reset();
    float pid_ix = 0.0f, pid_iy = 0.0f;
    uint32_t s_rng = c.sensor_seed, m_rng = c.sensor_seed ^ 0x13572468u;
    float suction_pen = 0.0f, vrs_pen = 0.0f, esc_pen = 0.0f, lat_explore = 0.0f;
    float last_fx = 0.0f, last_fy = 0.0f, last_fz = 0.0f;

    for (int tick = 0; tick < MAX_TICKS; ++tick) {
        const float t = tick * DT;

        // 5-tick (9 ms) delayed 240 deg LiDAR ring buffer
        const int ridx = (buf_idx + 1) % LIDAR_DELAY_TICKS;
        const float step_a = (2.0f * LIDAR_HALF_ARC) / (LIDAR_RAYS - 1);
        for (int i = 0; i < LIDAR_RAYS; ++i) {
            sp.lidar_clear[i] = lb_c[ridx][i];
            sp.lidar_ang[i]   = lb_a[ridx][i];
            sp.lidar_cos[i]   = lb_cs[ridx][i];
            sp.lidar_sin[i]   = lb_sn[ridx][i];
            float ang = yaw - LIDAR_HALF_ARC + step_a * i;
            float cs = std::cos(ang), sn = std::sin(ang);
            lb_c[buf_idx][i]  = cast_lidar_ray_dir(c, x, y, z, cs, sn);
            lb_a[buf_idx][i]  = ang;
            lb_cs[buf_idx][i] = cs;
            lb_sn[buf_idx][i] = sn;
        }
        buf_idx = ridx;

        if ((tick & (IMU_DIV - 1)) == 0) {
            sp.vx = vx + 0.08f * box_muller(s_rng);
            sp.vy = vy + 0.08f * box_muller(s_rng);
            sp.vz = vz + 0.06f * box_muller(s_rng);
            sp.ax_aero = (last_fx / MASS) + 0.30f * box_muller(s_rng);
            sp.ay_aero = (last_fy / MASS) + 0.30f * box_muller(s_rng);
            sp.az_aero = (last_fz / MASS) + 0.25f * box_muller(s_rng);
            sp.z_alt = z + 0.03f * box_muller(s_rng);
        }
        sp.yaw = yaw;
        sp.current_a = thrust_to_current(std::sqrt(ax_act * ax_act + ay_act * ay_act + az_act * az_act));
        sp.brownout_accum = brown_accum;
        sp.vrs_active = vrs_active;

        float cmd_ax = 0.0f, cmd_ay = 0.0f, cmd_az = GRAVITY;
        int esc_vec = 1;
        if (kind == ControllerKind::BCM) polar_homeostat_step(*genome, pstate, sp, cmd_ax, cmd_ay, cmd_az, esc_vec);
        else if (kind == ControllerKind::PID) spline_pid_step(sp, cmd_ax, cmd_ay, cmd_az, pid_ix, pid_iy);
        else if (kind == ControllerKind::APF) memoryless_apf_step(sp, cmd_ax, cmd_ay, cmd_az);
        else rollout_mppi16_step(sp, cmd_ax, cmd_ay, cmd_az, m_rng);

        float cm = std::sqrt(cmd_ax * cmd_ax + cmd_ay * cmd_ay + cmd_az * cmd_az);
        if (cm > A_MAX) { float sc = A_MAX / cm; cmd_ax *= sc; cmd_ay *= sc; cmd_az *= sc; }
        if (cmd_az < 0.0f) cmd_az = 0.0f;

        ax_act += ALPHA_M * (cmd_ax - ax_act);
        ay_act += ALPHA_M * (cmd_ay - ay_act);
        az_act += ALPHA_M * (cmd_az - az_act);

        float cur_a = thrust_to_current(std::sqrt(ax_act * ax_act + ay_act * ay_act + az_act * az_act));
        total_as += cur_a * DT;

        if (cur_a > BROWNOUT_I_THRESH) {
            brown_accum += DT;
            if (brown_accum > BROWNOUT_ACCUM_MAX) { res.brownout = true; res.sim_time = t; break; }
        }

        float v_down = -vz;
        float v_lat = std::sqrt(vx * vx + vy * vy);
        if (!vrs_active && v_down > VRS_VDOWN_TRIG) { vrs_active = true; res.vrs_triggered = true; }
        else if (vrs_active && (v_lat > VRS_CLEAR_LAT || v_down < VRS_CLEAR_VDOWN)) vrs_active = false;
        float tmult = vrs_active ? VRS_THRUST_MULT : 1.0f;
        if (vrs_active) { vrs_time += DT; vrs_pen += DT; }

        float wx, wy, wz;
        sample_wind(c, x, y, z, t, wx, wy, wz);
        float rvx = vx - wx, rvy = vy - wy, rvz = vz - wz;
        float rmag = std::sqrt(rvx * rvx + rvy * rvy + rvz * rvz);
        float df = -0.5f * RHO_AIR * CD_A * rmag;
        float fx_d = df * rvx, fy_d = df * rvy, fz_d = df * rvz;

        float wnx, wny;
        float cl = nearest_wall(c, x, y, z, wnx, wny);
        if (cl < res.min_clearance) res.min_clearance = cl;
        float fx_s = 0.0f, fy_s = 0.0f;
        if (cl > 0.0f && cl < SUCTION_BAND) {
            res.suction_hit = true;
            float us = (SUCTION_BAND - cl) * (1.0f / SUCTION_BAND);
            float fs = SUCTION_KS * (us * us) / std::max(cl, 0.03f);
            fx_s = -fs * wnx; fy_s = -fs * wny;
            suction_pen += DT * (1.0f + 4.0f * us);
        }
        last_fx = fx_d + fx_s; last_fy = fy_d + fy_s; last_fz = fz_d;

        vx += (tmult * ax_act + last_fx / MASS) * DT;
        vy += (tmult * ay_act + last_fy / MASS) * DT;
        vz += (tmult * az_act + last_fz / MASS - GRAVITY) * DT;
        x += vx * DT; y += vy * DT; z += vz * DT;

        float dyaw = wrap_angle(((v_lat > 0.75f) ? std::atan2(vy, vx) : c.bearing_ang) - yaw);
        yaw = wrap_angle(yaw + fclamp(dyaw, -2.2f * DT, 2.2f * DT));
        if (esc_vec == 0) esc_pen += DT;

        float prog = (x - c.start_x) * bear_x + (y - c.start_y) * bear_y;
        if (prog > res.max_downhill) {
            if (prog > res.max_downhill + 0.35f) best_prog_t = t;
            res.max_downhill = prog;
        }
        res.dist_downhill = prog;
        lat_explore = std::max(lat_explore, std::fabs(y - c.start_y));

        if (record_replay && (tick % replay_stride == 0)) {
            res.replay.push_back({t, x, y, z, vx, vy, wx, wy, cl, cur_a, brown_accum,
                                  vrs_active ? 1 : 0, esc_vec, cmd_ax, cmd_ay});
        }

        float ncl = nearest_wall(c, x, y, z, wnx, wny);
        if (ncl <= 0.0f) { res.collision = true; res.sim_time = t; break; }
        if (z - AIRFRAME_R <= Z_MIN_FLOOR) {
            if (vrs_active || vrs_time > 0.05f) res.vrs_fail = true;
            else res.collision = true;
            res.sim_time = t; break;
        }
        if (z > Z_MAX_CEIL) { z = Z_MAX_CEIL; if (vz > 0.0f) vz = 0.0f; }
        if (train_early_stop && (t - best_prog_t) > 7.0f && t > 8.0f) { res.battery_stall = true; res.sim_time = t; break; }
        if (total_as >= BATTERY_AS_BUDGET) { res.battery_stall = true; res.sim_time = t; break; }
        if (prog >= c.goal_dist) {
            res.success = true; res.sim_time = t;
            if (record_replay) {
                res.replay.push_back({t, x, y, z, vx, vy, wx, wy, ncl, cur_a, brown_accum,
                                      vrs_active ? 1 : 0, esc_vec, cmd_ax, cmd_ay});
            }
            break;
        }
        res.sim_time = t;
    }

    if (!res.success && !res.collision && !res.brownout && !res.vrs_fail && !res.battery_stall)
        res.battery_stall = true;
    if (res.vrs_triggered && vrs_time > 0.35f && !res.success && !res.collision && !res.brownout)
        res.vrs_fail = true;
    res.total_as = total_as;
    res.mean_current = total_as / std::max(res.sim_time, DT);

    // 3 Blind Downhill Percolation Rules:
    float r = 1.6f * res.max_downhill + 0.6f * res.dist_downhill;
    if (res.success) r += 95.0f + 1.8f * (EPISODE_T_MAX - res.sim_time) + 0.06f * (BATTERY_AS_BUDGET - total_as);
    if (c.archetype == 0) r += 0.9f * std::min(lat_explore, 9.0f);
    r -= 14.0f * suction_pen + 8.0f * vrs_pen + 6.0f * esc_pen + 18.0f * brown_accum;
    if (res.collision) r -= 32.0f;
    if (res.brownout) r -= 42.0f;
    if (res.vrs_fail) r -= 38.0f;
    if (res.battery_stall) r -= 18.0f;
    res.reward = r;
    return res;
}

// --- Multi-Threaded Antithetic sep-NES (strictly <= 2 worker threads) ---
static PolarGenome evolve_polar_homeostat(int gens, int pop_size, int n_threads) {
    std::vector<Canyon> train_bank;
    for (int i = 0; i < 6; ++i) train_bank.push_back(make_u_trap_canyon(i, 1000 + i * 37));
    for (int i = 0; i < 6; ++i) train_bank.push_back(make_shear_alley_canyon(6 + i, 2000 + i * 53));
    for (int i = 0; i < 6; ++i) train_bank.push_back(make_dense_city_canyon(12 + i, 3000 + i * 71));

    PolarGenome mu; mu.init_prior();
    std::array<float, N_PARAMS> sigma;
    sigma.fill(0.08f);
    for (int i = 0; i < 30; ++i) sigma[i] = 0.09f;
    for (int i = 120; i < 136; ++i) sigma[i] = 0.14f;
    for (int i = 242; i < 266; ++i) sigma[i] = 0.12f * std::max(0.4f, std::fabs(mu.p[i]));

    std::mt19937 rng(20261231u);
    std::normal_distribution<float> nd(0.0f, 1.0f);
    PolarGenome best_genome = mu;
    float best_eval = -1e9f;

    int half_pop = pop_size / 2;
    std::vector<std::array<float, N_PARAMS>> eps(half_pop);
    std::vector<float> fit_p(half_pop), fit_n(half_pop);
    std::vector<int> suc_p(half_pop), suc_n(half_pop);
    std::array<float, N_PARAMS> m_g{}, v_g{};
    m_g.fill(0.0f); v_g.fill(0.0f);

    auto t0 = std::chrono::steady_clock::now();
    std::cout << "[sep-NES] Evolving BCM-NoTree-PolarHomeostat (" << N_PARAMS << " params, "
              << gens << " gens, pop=" << pop_size << ", threads=" << n_threads << ")...\n" << std::flush;

    std::vector<PolarGenome> elites;
    std::vector<float> elite_scores;
    auto push_elite = [&](const PolarGenome& g, float sc) {
        elites.push_back(g); elite_scores.push_back(sc);
        if (elites.size() > 6) {
            size_t worst = 0;
            for (size_t i = 1; i < elite_scores.size(); ++i)
                if (elite_scores[i] < elite_scores[worst]) worst = i;
            elites.erase(elites.begin() + worst);
            elite_scores.erase(elite_scores.begin() + worst);
        }
    };

    for (int gen = 0; gen < gens; ++gen) {
        // Balanced 3-archetype triplet every generation (1 U-trap + 1 Shear Alley + 1 Dense City)
        const int b0 = (gen % 6);
        const int b1 = 6 + (gen % 6);
        const int b2 = 12 + (gen % 6);
        for (int k = 0; k < half_pop; ++k)
            for (int i = 0; i < N_PARAMS; ++i) eps[k][i] = nd(rng);

        auto worker = [&](int tid) {
            PolarGenome gp, gn;
            for (int k = tid; k < half_pop; k += n_threads) {
                for (int i = 0; i < N_PARAMS; ++i) {
                    float d = sigma[i] * eps[k][i];
                    gp.p[i] = mu.p[i] + d;
                    gn.p[i] = mu.p[i] - d;
                }
                auto rp0 = simulate_episode(train_bank[b0], ControllerKind::BCM, &gp, false, 25, true);
                auto rp1 = simulate_episode(train_bank[b1], ControllerKind::BCM, &gp, false, 25, true);
                auto rp2 = simulate_episode(train_bank[b2], ControllerKind::BCM, &gp, false, 25, true);
                auto rn0 = simulate_episode(train_bank[b0], ControllerKind::BCM, &gn, false, 25, true);
                auto rn1 = simulate_episode(train_bank[b1], ControllerKind::BCM, &gn, false, 25, true);
                auto rn2 = simulate_episode(train_bank[b2], ControllerKind::BCM, &gn, false, 25, true);
                fit_p[k] = (rp0.reward + rp1.reward + rp2.reward) / 3.0f;
                fit_n[k] = (rn0.reward + rn1.reward + rn2.reward) / 3.0f;
                suc_p[k] = (rp0.success ? 1 : 0) + (rp1.success ? 1 : 0) + (rp2.success ? 1 : 0);
                suc_n[k] = (rn0.success ? 1 : 0) + (rn1.success ? 1 : 0) + (rn2.success ? 1 : 0);
            }
        };
        std::vector<std::thread> ths;
        for (int t = 0; t < n_threads; ++t) ths.emplace_back(worker, t);
        for (auto& th : ths) th.join();

        float mean_f = 0.0f, var_f = 0.0f, gen_best = -1e9f, mean_s = 0.0f;
        int bk = 0; bool bpos = true;
        for (int k = 0; k < half_pop; ++k) {
            mean_f += fit_p[k] + fit_n[k];
            mean_s += (suc_p[k] + suc_n[k]) / 3.0f;
            if (fit_p[k] > gen_best) { gen_best = fit_p[k]; bk = k; bpos = true; }
            if (fit_n[k] > gen_best) { gen_best = fit_n[k]; bk = k; bpos = false; }
        }
        mean_f /= pop_size; mean_s /= pop_size;

        // Snapshot winning candidate BEFORE updating mu and sigma!
        PolarGenome cand;
        float sgn = bpos ? 1.0f : -1.0f;
        for (int i = 0; i < N_PARAMS; ++i) cand.p[i] = mu.p[i] + sgn * sigma[i] * eps[bk][i];
        push_elite(cand, gen_best);
        if (gen_best > best_eval) { best_eval = gen_best; best_genome = cand; }

        for (int k = 0; k < half_pop; ++k) {
            float dp = fit_p[k] - mean_f, dn = fit_n[k] - mean_f;
            var_f += dp * dp + dn * dn;
        }
        float std_f = std::sqrt(var_f / pop_size + 1e-6f);
        float lr = 0.07f * (1.0f - 0.55f * (float(gen) / float(gens)));
        float bc1 = 1.0f - std::pow(0.85f, float(gen + 1));
        float bc2 = 1.0f - std::pow(0.99f, float(gen + 1));

        for (int i = 0; i < N_PARAMS; ++i) {
            float gs = 0.0f;
            for (int k = 0; k < half_pop; ++k) gs += ((fit_p[k] - fit_n[k]) / (2.0f * std_f)) * eps[k][i];
            float grad = gs / half_pop;
            m_g[i] = 0.85f * m_g[i] + 0.15f * grad;
            v_g[i] = 0.99f * v_g[i] + 0.01f * grad * grad;
            mu.p[i] += lr * sigma[i] * ((m_g[i] / bc1) / (std::sqrt(v_g[i] / bc2) + 1e-6f));
            sigma[i] *= 0.992f;
        }

        if ((gen % 5 == 0) || gen == gens - 1) {
            float el = std::chrono::duration<float>(std::chrono::steady_clock::now() - t0).count();
            std::cout << "  gen " << std::setw(2) << gen
                      << " | meanR=" << std::fixed << std::setprecision(1) << std::setw(6) << mean_f
                      << " | bestR=" << std::setw(6) << gen_best
                      << " | succ=" << (mean_s * 100.0f) << "%"
                      << " | elapsed=" << el << "s\n" << std::flush;
        }
    }

    // Evaluate mu + top elite pool across ALL 18 training canyons (full 26s physics!)
    elites.push_back(mu);
    PolarGenome winner = mu;
    int win_s = -1; float win_r = -1e9f;
    for (size_t ei = 0; ei < elites.size(); ++ei) {
        int sc = 0; float sr = 0.0f;
        for (const auto& cn : train_bank) {
            auto r = simulate_episode(cn, ControllerKind::BCM, &elites[ei]);
            sr += r.reward;
            if (r.success) ++sc;
        }
        if (sc > win_s || (sc == win_s && sr > win_r)) {
            win_s = sc; win_r = sr; winner = elites[ei];
        }
    }
    std::cout << "[sep-NES] Train-18 winner: succ=" << (win_s * 100.0f / 18.0f)
              << "% (R=" << (win_r / 18.0f) << ")\n" << std::flush;
    return winner;
}

struct BenchStats {
    std::string name, tag;
    int n = 0, ram_bytes = 0, param_bytes = 0, stm32_cycles_est = 0;
    float success_pct = 0, mean_dist_m = 0, collision_pct = 0, suction_hit_pct = 0;
    float brownout_pct = 0, vrs_pct = 0, stall_pct = 0, mean_current_a = 0, mean_time_s = 0;
    float u_trap_succ_pct = 0, shear_succ_pct = 0, city_succ_pct = 0;
    double host_ns_per_tick = 0, stm32_us_est = 0;
};

static BenchStats eval_controller_200(const std::vector<Canyon>& canyons, ControllerKind kind,
                                      const PolarGenome* genome, const std::string& name,
                                      const std::string& tag, int n_threads) {
    int n = static_cast<int>(canyons.size());
    std::vector<EpisodeResult> results(n);
    auto worker = [&](int tid) {
        for (int i = tid; i < n; i += n_threads)
            results[i] = simulate_episode(canyons[i], kind, genome, false);
    };
    std::vector<std::thread> ths;
    for (int t = 0; t < n_threads; ++t) ths.emplace_back(worker, t);
    for (auto& th : ths) th.join();

    BenchStats st; st.name = name; st.tag = tag; st.n = n;
    int ac[3] = {0, 0, 0}, as[3] = {0, 0, 0};
    for (int i = 0; i < n; ++i) {
        const auto& r = results[i]; int a = canyons[i].archetype; ++ac[a];
        if (r.success) { st.success_pct += 1.0f; ++as[a]; }
        st.mean_dist_m += r.max_downhill;
        if (r.collision) st.collision_pct += 1.0f;
        if (r.suction_hit) st.suction_hit_pct += 1.0f;
        if (r.brownout) st.brownout_pct += 1.0f;
        if (r.vrs_fail || r.vrs_triggered) st.vrs_pct += 1.0f;
        if (r.battery_stall) st.stall_pct += 1.0f;
        st.mean_current_a += r.mean_current;
        st.mean_time_s += r.sim_time;
    }
    float inv = 100.0f / n;
    st.success_pct *= inv; st.collision_pct *= inv; st.suction_hit_pct *= inv;
    st.brownout_pct *= inv; st.vrs_pct *= inv; st.stall_pct *= inv;
    st.mean_dist_m /= n; st.mean_current_a /= n; st.mean_time_s /= n;
    st.u_trap_succ_pct = 100.0f * as[0] / std::max(1, ac[0]);
    st.shear_succ_pct  = 100.0f * as[1] / std::max(1, ac[1]);
    st.city_succ_pct   = 100.0f * as[2] / std::max(1, ac[2]);

    // Isolated controller step timing
    SensorPacket sp{};
    for (int i = 0; i < LIDAR_RAYS; ++i) {
        float a = -LIDAR_HALF_ARC + (2.0f * LIDAR_HALF_ARC * i) / (LIDAR_RAYS - 1);
        sp.lidar_ang[i] = a; sp.lidar_cos[i] = std::cos(a); sp.lidar_sin[i] = std::sin(a);
        sp.lidar_clear[i] = (i % 3 == 0) ? 2.4f : 7.5f;
    }
    sp.bear_x = 1.0f; sp.z_alt = 8.0f; sp.vx = 3.1f; sp.vy = 0.4f; sp.ax_aero = 5.2f; sp.current_a = 38.0f;
    PolarHomeostatState ps; ps.reset();
    float ax = 0, ay = 0, az = 0, sink = 0, ix = 0, iy = 0; int esc = 0; uint32_t mr = 42u;
    int iters = (kind == ControllerKind::MPPI) ? 10000 : 25000;
    auto ts = std::chrono::steady_clock::now();
    for (int it = 0; it < iters; ++it) {
        sp.ax_aero = 4.0f * ((it & 15) - 8) * 0.125f;
        if (kind == ControllerKind::BCM) polar_homeostat_step(*genome, ps, sp, ax, ay, az, esc);
        else if (kind == ControllerKind::PID) spline_pid_step(sp, ax, ay, az, ix, iy);
        else if (kind == ControllerKind::APF) memoryless_apf_step(sp, ax, ay, az);
        else rollout_mppi16_step(sp, ax, ay, az, mr);
        sink += ax + ay + az;
    }
    double ns = std::chrono::duration<double, std::nano>(std::chrono::steady_clock::now() - ts).count();
    if (sink == 12345.6789f) std::cerr << sink;
    st.host_ns_per_tick = ns / iters;

    if (kind == ControllerKind::BCM) {
        // 3,072 B live field + 12 B scalars + 3,072 B ping-pong stack scratch + ~256 B sensor packet = 6,412 B RAM (well <= 42,000 B!)
        st.ram_bytes = static_cast<int>(sizeof(PolarHomeostatState) + POLAR_STATE_FLOATS * sizeof(float) + sizeof(SensorPacket));
        st.param_bytes = N_PARAMS * sizeof(float); // 1,248 B
        // Exact zero-division op count: 4 ticks * 6 ch * 8 r * 16 s = 3,072 cell updates * ~36 Cortex-M7 scalar cycles (FMAs + loads/stores)
        // + ~16,500 cycles inject/readout = ~127,092 cycles (conservative 1.3x overhead margin -> 165,000 cycles!)
        st.stm32_cycles_est = 165000;
    } else if (kind == ControllerKind::PID) {
        st.ram_bytes = 256; st.param_bytes = 48; st.stm32_cycles_est = 3200;
    } else if (kind == ControllerKind::APF) {
        st.ram_bytes = 256; st.param_bytes = 32; st.stm32_cycles_est = 4600;
    } else {
        st.ram_bytes = 1280; st.param_bytes = 128; st.stm32_cycles_est = 148000;
    }
    st.stm32_us_est = st.stm32_cycles_est / 480.0;
    return st;
}

static void write_canyon_json(std::ostream& os, const Canyon& c) {
    os << "{\"id\":" << c.id << ",\"archetype\":" << c.archetype << ",\"label\":\"" << c.label << "\""
       << ",\"start\":[" << c.start_x << "," << c.start_y << "," << c.start_z << "]"
       << ",\"bearing_ang\":" << c.bearing_ang << ",\"goal_dist\":" << c.goal_dist << ",\"y_bound\":" << c.y_bound
       << ",\"blocks\":[";
    for (size_t i = 0; i < c.blocks.size(); ++i) {
        const auto& b = c.blocks[i];
        os << (i ? "," : "") << "[" << b.x0 << "," << b.y0 << "," << b.x1 << "," << b.y1 << "," << b.z_roof << "]";
    }
    os << "],\"vortices\":[";
    for (size_t i = 0; i < c.vortices.size(); ++i) {
        const auto& v = c.vortices[i];
        os << (i ? "," : "") << "[" << v.cx << "," << v.cy << "," << v.sigma << "," << v.speed_peak
           << "," << v.dir_sign << "," << v.shear_angle << "," << v.shear_amp << "," << v.vz_amp << "]";
    }
    os << "]}";
}

static void write_replay_json(std::ostream& os, const Canyon& c, const EpisodeResult& r) {
    os << "{\"canyon\":"; write_canyon_json(os, c);
    os << ",\"success\":" << (r.success ? "true" : "false")
       << ",\"collision\":" << (r.collision ? "true" : "false")
       << ",\"brownout\":" << (r.brownout ? "true" : "false")
       << ",\"vrs_fail\":" << (r.vrs_fail ? "true" : "false")
       << ",\"battery_stall\":" << (r.battery_stall ? "true" : "false")
       << ",\"suction_hit\":" << (r.suction_hit ? "true" : "false")
       << ",\"dist_downhill\":" << r.max_downhill
       << ",\"mean_current_a\":" << r.mean_current
       << ",\"sim_time_s\":" << r.sim_time
       << ",\"min_clearance_m\":" << r.min_clearance
       << ",\"frames\":[";
    for (size_t i = 0; i < r.replay.size(); ++i) {
        const auto& f = r.replay[i];
        os << (i ? "," : "") << std::fixed << std::setprecision(3)
           << "[" << f.t << "," << f.x << "," << f.y << "," << f.z << ","
           << f.vx << "," << f.vy << "," << f.wx << "," << f.wy << ","
           << f.clearance << "," << std::setprecision(1) << f.current_a << ","
           << std::setprecision(3) << f.brown_accum << "," << f.vrs << ","
           << f.escape_vec << "," << std::setprecision(2) << f.ax_cmd << "," << f.ay_cmd << "]";
    }
    os << "]}";
}

int main(int argc, char** argv) {
    static constexpr int N_THREADS = 2; // Strictly <= 2 worker threads
    int GENS = (argc > 1) ? std::atoi(argv[1]) : 75;
    int POP  = (argc > 2) ? std::atoi(argv[2]) : 32;

    std::cout << "=== Blind Downhill Percolation (downhill_water) ===\n";
    std::cout << "CORE FOCUS: STRICT NO-TREE CONTINUOUS POLAR HOMEOSTAT (16x8x6 = "
              << POLAR_STATE_FLOATS << " floats = " << (POLAR_STATE_FLOATS * 4) << " B, "
              << N_PARAMS << " params = " << (N_PARAMS * 4) << " B)\n" << std::flush;

    PolarGenome evolved; evolved.init_prior();
    if (GENS > 0) evolved = evolve_polar_homeostat(GENS, POP, N_THREADS);

    std::vector<Canyon> test_200;
    test_200.reserve(200);
    for (int i = 0; i < 70; ++i) test_200.push_back(make_u_trap_canyon(i, 900000u + i * 101u));
    for (int i = 0; i < 70; ++i) test_200.push_back(make_shear_alley_canyon(70 + i, 910000u + i * 107u));
    for (int i = 0; i < 60; ++i) test_200.push_back(make_dense_city_canyon(140 + i, 920000u + i * 113u));

    std::cout << "\n[Benchmark] Evaluating 4 controllers across 200 held-out unseen canyons...\n" << std::flush;
    auto print_row = [](const BenchStats& s) {
        std::cout << std::left << std::setw(26) << s.name
                  << std::right << std::fixed << std::setprecision(1)
                  << " | succ=" << std::setw(5) << s.success_pct << "%"
                  << " (U:" << std::setw(4) << s.u_trap_succ_pct
                  << "% S:" << std::setw(4) << s.shear_succ_pct
                  << "% C:" << std::setw(4) << s.city_succ_pct << "%)"
                  << " | dist=" << std::setw(5) << s.mean_dist_m << "m"
                  << " | col=" << std::setw(4) << s.collision_pct << "%"
                  << " | suct=" << std::setw(4) << s.suction_hit_pct << "%"
                  << " | brn=" << std::setw(4) << s.brownout_pct << "%"
                  << " | vrs=" << std::setw(4) << s.vrs_pct << "%"
                  << " | stl=" << std::setw(4) << s.stall_pct << "%"
                  << " | I=" << std::setw(4) << s.mean_current_a << "A"
                  << " | host=" << std::setw(5) << std::setprecision(0) << s.host_ns_per_tick << "ns"
                  << " | M7~" << s.stm32_cycles_est << "cyc\n" << std::flush;
    };
    auto s_bcm  = eval_controller_200(test_200, ControllerKind::BCM, &evolved,
        "BCM-NoTree-PolarHomeostat", "CORE FOCUS: 0-Tree 16x8x6 Polar Cellular Field (4 ticks/step)", N_THREADS);
    print_row(s_bcm);
    auto s_pid  = eval_controller_200(test_200, ControllerKind::PID, nullptr,
        "Spline-PID-Tracker", "Baseline: Straight-centerline PID gust-fighter", N_THREADS);
    print_row(s_pid);
    auto s_apf  = eval_controller_200(test_200, ControllerKind::APF, nullptr,
        "Memoryless-APF", "Baseline: Classical memoryless Artificial Potential Field", N_THREADS);
    print_row(s_apf);
    auto s_mppi = eval_controller_200(test_200, ControllerKind::MPPI, nullptr,
        "Rollout-MPPI-16", "[OUTSIDE CORE FOCUS — AUXILIARY TRAJECTORY ROLLOUT YARDSTICK]", N_THREADS);
    print_row(s_mppi);

    int idx_u = 0, idx_s = 70, idx_c = 140;
    for (int i = 0; i < 70; ++i)
        if (simulate_episode(test_200[i], ControllerKind::BCM, &evolved).success) { idx_u = i; break; }
    for (int i = 70; i < 140; ++i)
        if (simulate_episode(test_200[i], ControllerKind::BCM, &evolved).success) { idx_s = i; break; }
    for (int i = 140; i < 200; ++i)
        if (simulate_episode(test_200[i], ControllerKind::BCM, &evolved).success) { idx_c = i; break; }

    auto rep_u = simulate_episode(test_200[idx_u], ControllerKind::BCM, &evolved, true, 25);
    auto rep_s = simulate_episode(test_200[idx_s], ControllerKind::BCM, &evolved, true, 25);
    auto rep_c = simulate_episode(test_200[idx_c], ControllerKind::BCM, &evolved, true, 25);

    std::string out_path = "/home/antigravity/invariant-vector-chess/branches/08_downhill_water_wind_shear_control/downhill_metrics.json";
    std::ofstream f(out_path);
    f << std::fixed << std::setprecision(5);
    f << "{\n"
      << "  \"experiment\": \"Blind Downhill Percolation (downhill_water)\",\n"
      << "  \"core_focus\": \"STRICT NO-TREE CONTINUOUS POLAR HOMEOSTAT (0 rollout trees, 0 spline-tracking paths, persistent ego-centric 16x8x6 polar back-pressure field running 4 contractive ticks per 500 Hz step)\",\n"
      << "  \"container\": {\n"
      << "    \"control_hz\": 500, \"dt_s\": " << DT << ", \"mass_kg\": " << MASS
      << ", \"diameter_m\": 0.42, \"rotor_radius_m\": " << AIRFRAME_R
      << ", \"suction_band_m\": " << SUCTION_BAND << ", \"suction_ks\": " << SUCTION_KS
      << ", \"max_twr\": " << MAX_TWR << ", \"a_max_ms2\": " << A_MAX
      << ", \"motor_lag_tau_s\": " << TAU_M << ", \"vrs_vdown_trigger_ms\": " << VRS_VDOWN_TRIG
      << ", \"vrs_thrust_loss_pct\": 65, \"brownout_current_thresh_a\": " << BROWNOUT_I_THRESH
      << ", \"brownout_accum_limit_s\": " << BROWNOUT_ACCUM_MAX
      << ", \"battery_budget_as\": " << BATTERY_AS_BUDGET
      << ", \"lidar_cone_deg\": 240, \"lidar_range_m\": " << LIDAR_MAX_RANGE
      << ", \"lidar_sectors\": " << LIDAR_RAYS << ", \"lidar_delay_ticks\": " << LIDAR_DELAY_TICKS
      << ", \"imu_hz\": 125, \"max_gust_ms\": 28.0\n  },\n"
      << "  \"polar_homeostat\": {\n"
      << "    \"sectors\": " << POLAR_S << ", \"radial_bins\": " << POLAR_R << ", \"channels\": " << POLAR_C
      << ", \"state_floats\": " << POLAR_STATE_FLOATS << ", \"state_bytes\": " << (POLAR_STATE_FLOATS * 4)
      << ", \"cellular_ticks_per_step\": " << CELL_TICKS_PER_STEP
      << ", \"param_count\": " << N_PARAMS << ", \"param_bytes\": " << (N_PARAMS * 4)
      << ", \"rollout_trees\": 0, \"spline_paths\": 0,\n"
      << "    \"radial_edges_m\": [";
    for (int r = 0; r < POLAR_R; ++r) f << (r ? "," : "") << RAD_EDGES[r];
    f << "],\n    \"evolved_genome\": [";
    for (int i = 0; i < N_PARAMS; ++i) f << (i ? "," : "") << evolved.p[i];
    f << "]\n  },\n"
      << "  \"stm32h743_budget_audit\": {\n"
      << "    \"mcu\": \"STM32H743 (480 MHz Cortex-M7 FPU)\",\n"
      << "    \"budget_fraction\": \"1/3 worst-case\",\n"
      << "    \"ram_limit_bytes\": 42000, \"itcm_weight_code_target_bytes\": 21000,\n"
      << "    \"cycles_per_tick_ceiling\": 316000, \"us_per_tick_ceiling\": 660.0,\n"
      << "    \"bcm_live_state_bytes\": " << (POLAR_STATE_FLOATS * 4)
      << ", \"bcm_controller_ram_bytes\": " << s_bcm.ram_bytes
      << ", \"bcm_param_bytes\": " << s_bcm.param_bytes
      << ", \"bcm_host_ns_per_tick\": " << s_bcm.host_ns_per_tick
      << ", \"bcm_stm32_cycles_est\": " << s_bcm.stm32_cycles_est
      << ", \"bcm_stm32_us_est\": " << s_bcm.stm32_us_est << "\n  },\n"
      << "  \"benchmark_200_canyons\": [\n";
    auto ws = [&](const BenchStats& s, bool comma) {
        f << "    {\"name\":\"" << s.name << "\",\"framing_tag\":\"" << s.tag << "\",\"n_canyons\":" << s.n
          << ",\"success_pct\":" << s.success_pct << ",\"u_trap_success_pct\":" << s.u_trap_succ_pct
          << ",\"shear_alley_success_pct\":" << s.shear_succ_pct << ",\"dense_city_success_pct\":" << s.city_succ_pct
          << ",\"mean_dist_downhill_m\":" << s.mean_dist_m << ",\"collision_pct\":" << s.collision_pct
          << ",\"suction_cliff_hit_pct\":" << s.suction_hit_pct << ",\"brownout_pct\":" << s.brownout_pct
          << ",\"vrs_pct\":" << s.vrs_pct << ",\"battery_stall_pct\":" << s.stall_pct
          << ",\"mean_current_a\":" << s.mean_current_a << ",\"mean_time_s\":" << s.mean_time_s
          << ",\"host_ns_per_tick\":" << s.host_ns_per_tick << ",\"stm32_cycles_est\":" << s.stm32_cycles_est
          << ",\"stm32_us_est\":" << s.stm32_us_est << ",\"ram_bytes\":" << s.ram_bytes
          << ",\"param_bytes\":" << s.param_bytes << "}" << (comma ? "," : "") << "\n";
    };
    ws(s_bcm, true); ws(s_pid, true); ws(s_apf, true); ws(s_mppi, false);
    f << "  ],\n  \"replays\": {\n"
      << "    \"u_trap_escape\": "; write_replay_json(f, test_200[idx_u], rep_u); f << ",\n"
      << "    \"corner_shear_28ms\": "; write_replay_json(f, test_200[idx_s], rep_s); f << ",\n"
      << "    \"narrow_alley_city\": "; write_replay_json(f, test_200[idx_c], rep_c); f << "\n  }\n}\n";
    std::cout << "\n[Done] Wrote " << out_path << "\n" << std::flush;
    return 0;
}
