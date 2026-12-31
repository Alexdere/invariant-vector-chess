# Blind Downhill Percolation (`downhill_water`) — Urban Canyon Wind-Shear Control

> **CORE FOCUS = STRICT NO-TREE CONTINUOUS POLAR HOMEOSTAT**
>
> `0` rollout trees · `0` spline-tracking paths · `0` GPS / map / future-gust access.  
> Persistent ego-centric **`16 × 8 × 6` polar back-pressure field** (`768` floats = `3,072 B` live state) running **`4` contractive cellular ticks per `500 Hz` step** with a shared **`312`-float local rule genome (`1,248 B` < `1.6 KB`)**.
>
> Note: `Rollout-MPPI-16` is included strictly as **`[OUTSIDE CORE FOCUS — AUXILIARY TRAJECTORY ROLLOUT YARDSTICK]`** to separate memoryless horizon sampling from persistent continuous field percolation.

---

## 1. Hard Sealed Physical Container (`500 Hz`, `dt = 0.002 s`)

| Parameter | Value / Law |
|---|---|
| Simulation Model | 2.5D rigid-body `(x, y, z)` position + `(vx, vy, vz)` velocity with concrete AABBs (`z_roof = 26–36 m`) |
| Airframe | `1.8 kg`, `0.42 m` tip-to-tip (`r = 0.21 m` rotor disc radius); hard wall collision at clearance `d <= 0.0 m` |
| Wall-Suction Cliff | For `0 < d < 0.18 m`: `F_suction = 1.85 * ((0.18 - d) / 0.18)^2 / max(d, 0.03)` pulling directly into nearest wall |
| Motors & Slew Lag | Max TWR `3.4:1` (`a_max = 33.354 m/s^2`), first-order lag `tau_m = 0.014 s` (`14 ms`) |
| Ratchet 1: VRS | Descent `v_down > 4.2 m/s` triggers `65%` thrust collapse (`0.35x` multiplier); clears once lateral `> 2.0 m/s` or descent `< 2.5 m/s` |
| Ratchet 2: Brownout | Superlinear current `I(t)` (`hover = 22.0 A`, `max 3.4g = 117.9 A`); sustained `I > 95 A` accumulated `> 0.800 s` triggers mid-air reboot |
| Battery Amp-Hour Clock | `620 A·s` usable budget (`EPISODE_T_MAX = 26.0 s`); hovering safely forever dies |
| Blindfold Sensors | Zero GPS; `125 Hz` noisy IMU + optical-flow velocity (every 4 ticks); `12 m` forward `240°` LiDAR (`16` rays, `9 ms` = 5-tick ring-buffer delay, `5 cm` quant `< 3 m` / `20 cm` quant `>= 3 m`, blind `120°` behind) |
| Wind Shear Field | Divergence-free streamfunction vortices + sharp corner flip layer (`L_shear = 0.22 m`, flips `90°` over `< 0.5 m`), up to **`28 m/s`** peak gust + vertical downdrafts |

---

## 2. Strict No-Tree Polar Cellular Homeostat (`16 × 8 × 6`)

- **Radial bins (clearance from rotor disc edge, `m`)**: `[0.18, 0.45, 0.90, 1.80, 3.00, 5.20, 8.20, 12.00]` — fine resolution around the `0.18 m` suction cliff, coarser out to `12 m`.
- **6 Persistent Channels** (`768` floats = `3,072 B` live state):
  1. `ch0` (`P_wall`): wall & suction cliff back-pressure diffused inward and tangentially around corners.
  2. `ch1` (`M_occ`): persistent occupancy memory retained across the `120°` blind rear sector.
  3. `ch2` (`P_shear`): aerodynamic gust/shear curl pressure from IMU acceleration residual (`a_imu - a_thrust_model`).
  4. `ch3` (`Phi_esc`): downhill escape flow potential driven by the `2 km` tilted compass bearing gravity.
  5. `ch4` (`R_stress`): brownout (`I / 95 A`) + VRS descent ratchet stress.
  6. `ch5` (`H_lat`): persistent lateral percolation hysteresis breaking symmetry inside U-shaped cul-de-sacs.
- **Zero-division contractive cellular step**: `4` ping-pong ring ticks per `500 Hz` step using a monotone cubic saturation (`fast_tanh_c`), with **zero** divisions and **zero** `libm` calls inside the cellular kernel.
- **Evolution**: Multi-threaded antithetic sep-NES (`40` gens, `pop = 32`, `2` worker threads, balanced U-trap + `28 m/s` Shear Alley + Dense City triplet every generation, elite pool validated on all `18` training canyons) under the **3 Blind Downhill Percolation Rules** (zero-path bearing progress, conservation of escape, battery amp-hour clock).

---

## 3. STM32H743 `1/3` Worst-Case Budget Audit (`480 MHz` Cortex-M7 FPU)

| Metric | Measured / Est. | `1/3` Hard Limit | Utilization |
|---|---:|---:|---:|
| Live polar field (`16 × 8 × 6` floats) | `3,072 B` | — | — |
| Total controller RAM (live + ping-pong + latches + sensor packet) | **`6,484 B`** | `<= 42,000 B` | **`15.4%`** |
| Standalone genome weights (`312` floats) | **`1,248 B`** | `< 1,600 B` | `78.0%` |
| Isolated scalar `-Os -fno-exceptions -fno-rtti` `.text + .rodata` | **`8,081 B`** (`data=0, bss=0`) | — | — |
| Combined ITCM (`code + rodata + weights`) | **`9,329 B`** | `<= 21,000 B` | **`44.4%`** |
| Host latency (`polar_homeostat_step`) | `23,045 ns/tick` | — | — |
| Conservative Cortex-M7 FPU estimate (`500 Hz`, `4` ticks/step) | **`~165,000 cycles` (`343.8 µs`)** | `<= 316,000 cycles` (`660 µs`) | **`52.2%`** |

Verified with `/usr/bin/size` on an isolated scalar compilation of `polar_homeostat_step` (`g++ -std=c++20 -Os -fno-exceptions -fno-rtti -ffunction-sections -fdata-sections -fsingle-precision-constant -c`), yielding `text=8081, data=0, bss=0` (x86-64 `-Os` proxy; Cortex-M7 Thumb-2 code is typically smaller).

---

## 4. 200 Held-Out Unseen Urban Canyon Benchmark

Evaluated on **200 strictly held-out unseen canyons** (disjoint seeds `900000..929999`): `70` U-Trap Cul-de-Sacs, `70` `28 m/s` Corner Shear Alleys, `60` Dense City Blocks.

| Controller | Framing | Overall Escape | U-Trap (`n=70`) | Shear Alley (`n=70`) | Dense City (`n=60`) | Mean Downhill | Collision | Suction Hit | Brownout | VRS | Batt Stall | Mean `I` | Host `ns/tick` | M7 Cycles Est. |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **`BCM-NoTree-PolarHomeostat`** | **CORE FOCUS (0-Tree `16×8×6`)** | **`62.5%`** | **`70.0%`** | **`75.7%`** | `38.3%` | **`25.3 m`** | `29.5%` | `39.0%` | **`0.0%`** | **`0.0%`** | **`8.0%`** | `34.5 A` | `23,045` | `165,000` (`343.8 µs`) |
| `Rollout-MPPI-16` | `[OUTSIDE CORE FOCUS — AUXILIARY TRAJECTORY ROLLOUT YARDSTICK]` | `34.5%` | **`0.0%`** | `32.9%` | `76.7%` | `19.5 m` | `26.5%` | `27.5%` | `0.0%` | `0.0%` | `39.0%` | `26.6 A` | `12,782` | `148,000` (`308.3 µs`) |
| `Spline-PID-Tracker` | Baseline (straight-centerline PID) | `18.0%` | **`0.0%`** | `20.0%` | `36.7%` | `19.6 m` | `0.0%` | `1.5%` | `0.0%` | `0.0%` | `82.0%` | `31.6 A` | `47` | `3,200` (`6.7 µs`) |
| `Memoryless-APF` | Baseline (memoryless APF) | `13.0%` | **`5.7%`** | `15.7%` | `18.3%` | `15.5 m` | `16.0%` | `24.0%` | `4.0%` | `0.0%` | `67.0%` | `27.1 A` | `45` | `4,600` (`9.6 µs`) |

**Key empirical insight**: Short-horizon sampling (`Rollout-MPPI-16`) shines at open multi-gap slaloms (`76.7%` on Dense City), yet completely fails inside U-shaped cul-de-sacs (`0.0%`). By contrast, the persistent `16×8×6` polar back-pressure homeostat achieves **`70.0%` U-trap escape** and **`75.7%` `28 m/s` corner shear survival** with **`0.0%` brownouts**, **`0.0%` VRS failures**, and **`0` tree searches**.

---

## 5. Deliverables & Reproduction

- [downhill_water_sim.cpp](file:///home/antigravity/invariant-vector-chess/branches/08_downhill_water_wind_shear_control/downhill_water_sim.cpp) — Full `500 Hz` simulator, polar homeostat (AVX2 + exact scalar Cortex-M7 fallback), sep-NES evolution, baselines, and JSON exporter.
- [downhill_metrics.json](file:///home/antigravity/invariant-vector-chess/branches/08_downhill_water_wind_shear_control/downhill_metrics.json) — Evolved `312`-float polar genome, 200-canyon table, STM32 `-Os` audit, and 3 full trajectory replays (`u_trap_escape`, `corner_shear_28ms`, `narrow_alley_city`).
- [urban_canyon_wind_tunnel.html](file:///home/antigravity/invariant-vector-chess/branches/08_downhill_water_wind_shear_control/urban_canyon_wind_tunnel.html) — Standalone 60 FPS interactive wind-tunnel simulator embedding the evolved genome and running the live `16×8×6` polar homeostat in JS (switch scenarios, drag to drop new walls, tune `0–32 m/s` gusts, toggle polar ring overlay, compare `BCM` vs `PID` vs `APF` live).

```bash
# Compile strictly to /tmp/, run 40-gen balanced 3-archetype evolution + 200-canyon benchmark, and clean up:
g++ -std=c++20 -O3 -march=native -mavx2 -mfma -pthread downhill_water_sim.cpp -o /tmp/downhill_water_sim \
  && /tmp/downhill_water_sim 40 32 \
  && rm -f /tmp/downhill_water_sim
```
