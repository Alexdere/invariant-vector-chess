"""Kaggle ConnectX [CORE · 0-TREE] agent: 61B int8 contractive field (K=5, rho<1)."""
import math

_Q=(39,60,-19,47,-41,-85,7,-38,-1,90,24,74,84,-80,50,-69,-2,-3,9,-22,-15,-16,20,59,-4,98,7,-23,5,48,-49,27,6,6,-28,65,1,22,45,4,-10,-15,17,0,-4,-48,14,-5,36,34,-40,55,40,98,9,59,51,-28,6,-76,-1)
_W=tuple(q*(1.5/127.0) for q in _Q)
_W0,_W1,_W2,_BS,_WE,_BE,_WD,_UW=_W[0:10],_W[10:20],_W[20:30],_W[30:33],_W[33:39],_W[39:41],_W[41:49],_W[49:59]
_K0=1.0-(0.25+0.50/(1.0+math.exp(-max(-30.0,min(30.0,2.0*_W[59])))))
_K1=1.0-(0.25+0.50/(1.0+math.exp(-max(-30.0,min(30.0,2.0*_W[60])))))
_WINS=tuple(
  [(r*7+c,r*7+c+1,r*7+c+2,r*7+c+3)for r in range(6)for c in range(4)]
  +[(r*7+c,(r+1)*7+c,(r+2)*7+c,(r+3)*7+c)for r in range(3)for c in range(7)]
  +[(r*7+c,(r+1)*7+c+1,(r+2)*7+c+2,(r+3)*7+c+3)for r in range(3)for c in range(4)]
  +[(r*7+c,(r-1)*7+c+1,(r-2)*7+c+2,(r-3)*7+c+3)for r in range(3,6)for c in range(4)]
)
_NBR4,_NINV=[],[]
for _r in range(6):
  for _c in range(7):
    _ns=[(_r+_dr)*7+_c+_dc for _dr,_dc in((-1,0),(1,0),(0,-1),(0,1))if 0<=_r+_dr<6 and 0<=_c+_dc<7]
    _NINV.append(1.0/len(_ns))
    while len(_ns)<4:_ns.append(42)
    _NBR4.append(tuple(_ns))
_NBR4,_NINV=tuple(_NBR4),tuple(_NINV)
_MIR=tuple(r*7+(6-c)for r in range(6)for c in range(7))
_ELEV=tuple((5-r)/5.0 for r in range(6)for c in range(7))
_RIM=tuple(min(c,6-c)/3.0 for r in range(6)for c in range(7))
_PAR=tuple(1.0 if(r&1)else -1.0 for r in range(6)for c in range(7))
_R42=tuple(range(42))

def _eval_post(board,mover,use_term=True):
  opp=3-mover
  cb=[1 if x==mover else(-1 if x==opp else 0)for x in board]
  mb=[cb[i]for i in _MIR]
  if mb<cb:cb=mb
  u=[1 if x==1 else(8 if x==-1 else 0)for x in cb]
  supp=[0.0]*42;land=[]
  for c in range(7):
    gh=0
    for r in range(5,-1,-1):
      sq=r*7+c
      if cb[sq]==0:
        supp[sq]=1.0/(1.0+gh)
        if gh==0:land.append(sq)
        gh+=1
      else:gh=0
  ow_s=[0]*42;op_s=[0]*42;ow_m=[0]*42;op_m=[0]*42
  for a,b,c,d in _WINS:
    s=u[a]+u[b]+u[c]+u[d]
    if 1<=s<=4:
      if use_term and s==4:return -999.0
      ow_s[a]+=s;ow_s[b]+=s;ow_s[c]+=s;ow_s[d]+=s
      if s>ow_m[a]:ow_m[a]=s
      if s>ow_m[b]:ow_m[b]=s
      if s>ow_m[c]:ow_m[c]=s
      if s>ow_m[d]:ow_m[d]=s
    elif s in(8,16,24,32):
      op=s>>3;op_s[a]+=op;op_s[b]+=op;op_s[c]+=op;op_s[d]+=op
      if op>op_m[a]:op_m[a]=op
      if op>op_m[b]:op_m[b]=op
      if op>op_m[c]:op_m[c]=op
      if op>op_m[d]:op_m[d]=op
  D0=[0.0]*42;D1=[0.0]*42;v0=[0.0]*43;v1=[0.0]*43;n0=[0.0]*43;n1=[0.0]*43
  w00,w01,w02,w03,w04,w05,w06,w07,w08,w09=_W0
  w10,w11,w12,w13,w14,w15,w16,w17,w18,w19=_W1
  w20,w21,w22,w23,w24,w25,w26,w27,w28,w29=_W2
  bs0,bs1,bs2=_BS;we0,we1,we2,we3,we4,we5=_WE;be0,be1=_BE;th=math.tanh
  for sq in _R42:
    s0=cb[sq];s1=supp[sq];s2=ow_s[sq]*(1.0/12.0);s3=op_s[sq]*(1.0/12.0)
    s4=ow_m[sq]*0.25;s5=op_m[sq]*0.25;s6=_ELEV[sq];s7=_RIM[sq];s8=_PAR[sq];s9=1.0 if s1==1.0 else 0.0
    h0=bs0+w00*s0+w01*s1+w02*s2+w03*s3+w04*s4+w05*s5+w06*s6+w07*s7+w08*s8+w09*s9
    h1=bs1+w10*s0+w11*s1+w12*s2+w13*s3+w14*s4+w15*s5+w16*s6+w17*s7+w18*s8+w19*s9
    h2=bs2+w20*s0+w21*s1+w22*s2+w23*s3+w24*s4+w25*s5+w26*s6+w27*s7+w28*s8+w29*s9
    if h0<0.0:h0=0.0
    if h1<0.0:h1=0.0
    if h2<0.0:h2=0.0
    d0=be0+we0*h0+we1*h1+we2*h2;d1=be1+we3*h0+we4*h1+we5*h2
    D0[sq]=d0;D1[sq]=d1;v0[sq]=0.35*th(d0);v1[sq]=0.35*th(d1)
  wd0,wd1,wd2,wd3,wd4,wd5,wd6,wd7=_WD;k0,k1=_K0,_K1
  for _ in(1,2,3,4):
    for sq in _R42:
      a0,a1,a2,a3=_NBR4[sq];inv_n=_NINV[sq];x0=v0[sq];x1=v1[sq]
      nb0=(v0[a0]+v0[a1]+v0[a2]+v0[a3])*inv_n;nb1=(v1[a0]+v1[a1]+v1[a2]+v1[a3])*inv_n
      n0[sq]=k0*x0+0.35*th(D0[sq]+wd0*x0+wd1*x1+wd2*nb0+wd3*nb1)
      n1[sq]=k1*x1+0.35*th(D1[sq]+wd4*x0+wd5*x1+wd6*nb0+wd7*nb1)
    v0,n0=n0,v0;v1,n1=n1,v1
  v0s,v1s=v0[:42],v1[:42];ls0=0.0;ls1=0.0;os0=0.0;os1=0.0
  for sq in land:ls0+=v0[sq];ls1+=v1[sq]
  for sq in _R42:
    cv=cb[sq]
    if cv>0:os0+=v0[sq];os1+=v1[sq]
    elif cv<0:os0-=v0[sq];os1-=v1[sq]
  u0,u1,u2,u3,u4,u5,u6,u7,u8,u9=_UW
  return u0*(sum(v0s)/42.0)+u1*(sum(v1s)/42.0)+u2*max(v0s)+u3*max(v1s)+u4*min(v0s)+u5*min(v1s)+u6*(ls0/7.0)+u7*(ls1/7.0)+u8*(os0/42.0)+u9*(os1/42.0)

def agent(obs,config=None):
  board=obs["board"]if isinstance(obs,dict)else obs.board
  mark=int(obs["mark"]if isinstance(obs,dict)else obs.mark)
  bc,bs=-1,1e18
  for c in range(7):
    if board[c]!=0:continue
    nb=list(board);r=5
    while r>=0 and nb[r*7+c]!=0:r-=1
    nb[r*7+c]=mark;sc=_eval_post(nb,mark,True)
    if sc<bs-1e-12:bs,bc=sc,c
    elif abs(sc-bs)<=1e-12 and(abs(c-3)<abs(bc-3)or(abs(c-3)==abs(bc-3)and c<bc)):bc=c
  return int(bc)
