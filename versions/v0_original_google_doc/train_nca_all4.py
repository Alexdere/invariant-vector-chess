#!/usr/bin/env python3
"""
Unified PyTorch Differentiable NCA Lesion Trainer (Setups 1, 2, 3, and 4)
Install: pip install torch chess
Run all 4: python train_nca_all4.py --setup all --steps 400
"""
import argparse, base64, random
import chess
import torch
import torch.nn as nn
import torch.nn.functional as F

PIECE_VAL = {1: 1.0, 2: 3.1, 3: 3.25, 4: 5.0, 5: 9.2, 6: 4.0}

# Precompute 64-square neighbor tables for vectorized differentiable stencils
def build_stencils():
    moore = [[] for _ in range(64)]
    knights = [[] for _ in range(64)]
    rays = [[] for _ in range(64)]  # 8 directional ray lists per square
    r_dirs = [(-1,0),(1,0),(0,-1),(0,1),(-1,-1),(-1,1),(1,-1),(1,1)]
    k_dirs = [(-2,-1),(-2,1),(-1,-2),(-1,2),(1,-2),(1,2),(2,-1),(2,1)]

    for sq in range(64):
        r, c = sq >> 3, sq & 7
        for dr in (-1, 0, 1):
            for dc in (-1, 0, 1):
                if (dr or dc) and 0 <= r + dr < 8 and 0 <= c + dc < 8:
                    moore[sq].append((r + dr) * 8 + (c + dc))
        for dr, dc in k_dirs:
            if 0 <= r + dr < 8 and 0 <= c + dc < 8:
                knights[sq].append((r + dr) * 8 + (c + dc))
        for d_idx, (dr, dc) in enumerate(r_dirs):
            ray = []
            for k in range(1, 8):
                nr, nc = r + dr * k, c + dc * k
                if 0 <= nr < 8 and 0 <= nc < 8:
                    ray.append((nr * 8 + nc, d_idx < 4))
                else:
                    break
            rays[sq].append(ray)
    return moore, knights, rays

MOORE, KNIGHTS, RAYS = build_stencils()

def board_to_array(board: chess.Board) -> list[int]:
    # Match WGSL layout: sq 0 = a8 (rank 7, file 0) .. sq 63 = h1 (rank 0, file 7)
    arr = [0] * 64
    for sq, piece in board.piece_map().items():
        rank, file = sq >> 3, sq & 7
        ui_sq = (7 - rank) * 8 + file
        arr[ui_sq] = piece.piece_type if piece.color == chess.WHITE else -piece.piece_type
    return arr

def teacher_score(board: chess.Board, engine_color: bool) -> float:
    """Built-in structural + tactical teacher (higher = healthier for engine_color)."""
    if board.is_checkmate():
        return -50.0 if board.turn == engine_color else 50.0
    score = 0.0
    for sq, p in board.piece_map().items():
        sgn = 1.0 if p.color == engine_color else -1.0
        v = 0.0 if p.piece_type == chess.KING else PIECE_VAL[p.piece_type]
        r, f = sq >> 3, sq & 7
        center = 1.0 - (abs(r - 3.5) + abs(f - 3.5)) * 0.08
        score += sgn * (v + 0.18 * center)
        # Penalize hanging pieces immediately
        if board.is_attacked_by(not p.color, sq) and not board.is_attacked_by(p.color, sq):
            score -= sgn * v * 0.55
    # King shelter / trauma term
    ksq = board.king(engine_color)
    if ksq is not None:
        attackers = len(board.attackers(not engine_color, ksq))
        score -= attackers * 1.4
    return score

class ChessMorphNCA(nn.Module):
    """Exact mirror of the 664-parameter WGSL shader MLP & physics stencils."""
    def __init__(self, setup_mode: int = 3):
        super().__init__()
        self.setup_mode = setup_mode
        self.fc1 = nn.Linear(32, 16)
        self.fc2 = nn.Linear(16, 8)
        # Initialize close to stable identity / homeostatic damping
        nn.init.normal_(self.fc1.weight, 0.0, 0.15)
        nn.init.zeros_(self.fc1.bias)
        nn.init.normal_(self.fc2.weight, 0.0, 0.08)
        nn.init.zeros_(self.fc2.bias)

    def gather_stencils(self, state: torch.Tensor, occ: torch.Tensor):
        # state: [B, 64, 8], occ: [B, 64] integer piece codes
        B = state.shape[0]
        device = state.device
        m_out = torch.zeros_like(state)
        r_out = torch.zeros_like(state)
        j_out = torch.zeros_like(state)

        ap = occ.abs()
        for sq in range(64):
            m_out[:, sq] = state[:, MOORE[sq]].sum(dim=1) * 0.125
            if self.setup_mode >= 2:
                # Knight jumps boosted when source holds a knight
                if KNIGHTS[sq]:
                    k_idx = KNIGHTS[sq]
                    k_boost = torch.where(ap[:, k_idx] == 2, 1.15, 0.20).unsqueeze(-1)
                    j_out[:, sq] = (state[:, k_idx] * k_boost).sum(dim=1) * 0.25
                # Blocker-attenuated rays (0.25 X-ray bleed through first blocker)
                acc_r = torch.zeros((B, 8), device=device)
                for ray in RAYS[sq]:
                    atten = torch.ones((B, 1), device=device)
                    for nsq, is_ortho in ray:
                        np_code = ap[:, nsq]
                        if is_ortho:
                            s_boost = torch.where((np_code == 4) | (np_code == 5), 1.0, 0.35).unsqueeze(-1)
                        else:
                            s_boost = torch.where((np_code == 3) | (np_code == 5), 1.0, 0.35).unsqueeze(-1)
                        acc_r = acc_r + state[:, nsq] * atten * s_boost
                        atten = torch.where(np_code.unsqueeze(-1) != 0, atten * 0.25, atten)
                r_out[:, sq] = acc_r * 0.18
        return m_out, r_out, j_out

    def forward(self, occ: torch.Tensor, persp: float = -1.0, ticks: int = 6) -> torch.Tensor:
        # occ: [B, 64]
        B, _ = occ.shape
        device = occ.device
        rel = torch.sign(occ).float() * persp
        ap = occ.abs()

        vals = torch.zeros_like(rel)
        for k, v in PIECE_VAL.items():
            vals = torch.where(ap == k, float(v), vals)

        coords = torch.arange(64, device=device)
        r, c = (coords >> 3).float(), (coords & 7).float()
        cb = (1.0 - ((r - 3.5).abs() + (c - 3.5).abs()) * 0.12).unsqueeze(0)

        pole = torch.where(ap == 6, torch.where(rel > 0, -1.0, 1.0), 0.0)
        state = torch.zeros((B, 64, 8), device=device)
        state[:, :, 0] = rel * vals * 0.25
        state[:, :, 1] = pole
        state[:, :, 2] = F.relu(rel) * 0.3 * cb
        state[:, :, 3] = F.relu(-rel) * 0.3

        for _ in range(ticks):
            m, ry, jp = self.gather_stencils(state, occ)
            if self.setup_mode == 1:
                # Setup 1 masks out long-range ray/jump inputs so MLP learns pure 3x3 Soma/Sink field
                ry = torch.zeros_like(ry)
                jp = torch.zeros_like(jp)
            inp = torch.cat([state, m, ry, jp], dim=-1)  # [B, 64, 32]
            delta = torch.tanh(self.fc2(F.relu(self.fc1(inp)))) * 0.35
            nxt = torch.clamp(state + delta, -2.5, 2.5)

            # Re-anchor boundary poles & material sources (avoiding in-place autograd overwrite)
            ch0 = torch.where(ap != 0, nxt[:, :, 0] * 0.4 + rel * vals * 0.32 * 0.6, nxt[:, :, 0])
            ch1 = torch.where(ap == 6, pole, nxt[:, :, 1])
            state = torch.cat([ch0.unsqueeze(-1), ch1.unsqueeze(-1), nxt[:, :, 2:]], dim=-1)

        f0, f1, f2, f3 = state[:, :, 0], state[:, :, 1], state[:, :, 2], state[:, :, 3]
        err = -rel * vals * 1.15 + (f3 - f2) * (0.42 + cb * 0.25)
        err = err + torch.where(f1 < -0.25, F.relu(f3 * 2.6 - f2 * 0.8) * f1.abs() * 2.4, 0.0)
        err = err - torch.where(f1 > 0.25, f2 * f1 * 1.35, 0.0)
        err = err + torch.where((rel > 0) & (ap != 6), F.relu(f3 - f2 * 0.85) * vals * 0.48, 0.0)
        return err.sum(dim=1)  # Total organism trauma [B]

    def export_int8_b64(self) -> str:
        # Pack in exact WGSL flat index order: W1[32,16], B1[16], W2[16,8], B2[8] = 664 bytes
        w1 = self.fc1.weight.detach().cpu().t().reshape(-1)  # [32, 16]
        b1 = self.fc1.bias.detach().cpu().reshape(-1)        # [16]
        w2 = self.fc2.weight.detach().cpu().t().reshape(-1)  # [16, 8]
        b2 = self.fc2.bias.detach().cpu().reshape(-1)        # [8]
        flat = torch.cat([w1, b1, w2, b2]).clamp(-1.5, 1.5)
        q = torch.round(flat * (127.0 / 1.5)).to(torch.int8).numpy().tobytes()
        return base64.b64encode(q).decode("ascii")

def sample_lesioned_position() -> chess.Board:
    """Roll out a random plausible game 8..34 plies, ending after White inflicts a lesion (Black to heal)."""
    b = chess.Board()
    plies = random.randint(4, 17) * 2 + 1  # Odd ply -> Black's turn to restore
    for _ in range(plies):
        moves = list(b.legal_moves)
        if not moves:
            return chess.Board( "rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2" )
        # Bias toward captures/checks 35% of the time to expose sharp lesions
        tactical = [m for m in moves if b.is_capture(m) or b.gives_check(m)]
        b.push(random.choice(tactical if (tactical and random.random() < 0.35) else moves))
    if b.is_game_over() or len(list(b.legal_moves)) < 3:
        return sample_lesioned_position()
    return b

def train_setup(setup_id: int, steps: int, device: str):
    print(f"\n=== Training Setup {setup_id} on {device} ({steps} lesion episodes) ===")
    model = ChessMorphNCA(setup_mode=setup_id).to(device)
    opt = torch.optim.AdamW(model.parameters(), lr=3e-3, weight_decay=1e-4)

    running_loss = 0.0
    for step in range(1, steps + 1):
        board = sample_lesioned_position()
        legal = list(board.legal_moves)
        random.shuffle(legal)
        legal = legal[:16]  # Cap candidate subsample for fast iteration

        cand_arrays = []
        target_health = []

        for m in legal:
            board.push(m)
            if setup_id < 4:
                # 1-Ply restoration target
                cand_arrays.append(board_to_array(board))
                target_health.append(teacher_score(board, chess.BLACK))
            else:
                # Setup 4: 2-Ply worst counter-lesion target (Spinal Reflex)
                replies = list(board.legal_moves)
                if not replies:
                    cand_arrays.append(board_to_array(board))
                    target_health.append(teacher_score(board, chess.BLACK))
                else:
                    worst_board, worst_h = None, 1e9
                    for rep in replies[:12]:
                        board.push(rep)
                        h = teacher_score(board, chess.BLACK)
                        if h < worst_h:
                            worst_h = h
                            worst_board = board_to_array(board)
                        board.pop()
                    cand_arrays.append(worst_board)
                    target_health.append(worst_h)
            board.pop()

        occ_t = torch.tensor(cand_arrays, dtype=torch.long, device=device)
        health_t = torch.tensor(target_health, dtype=torch.float32, device=device)

        opt.zero_grad()
        pred_trauma = model(occ_t, persp=-1.0, ticks=6)  # Lower trauma should align with higher health

        # Pairwise ranking + smooth trauma alignment loss
        diff_pred = pred_trauma.unsqueeze(1) - pred_trauma.unsqueeze(0)
        diff_true = health_t.unsqueeze(0) - health_t.unsqueeze(1)  # Positive if i is healthier than j
        mask = (diff_true > 0.25).float()
        loss = (F.softplus(diff_pred + 0.6) * mask).sum() / (mask.sum() + 1.0)

        loss.backward()
        torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
        opt.step()

        running_loss += loss.item()
        if step % max(1, steps // 5) == 0:
            print(f"  step {step:4d}/{steps} | pairwise lesion loss: {running_loss / max(1, steps // 5):.4f}")
            running_loss = 0.0

    b64 = model.export_int8_b64()
    print(f"\n[Setup {setup_id} INT8 GENOME_B64 (664 bytes quantized)]:\n{b64}\n")
    return b64

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--setup", default="all", choices=["1", "2", "3", "4", "all"])
    ap.add_argument("--steps", type=int, default=300)
    args = ap.parse_args()

    dev = "cuda" if torch.cuda.is_available() else ("mps" if torch.backends.mps.is_available() else "cpu")
    targets = [1, 2, 3, 4] if args.setup == "all" else [int(args.setup)]
    for s in targets:
        train_setup(s, args.steps, dev)
