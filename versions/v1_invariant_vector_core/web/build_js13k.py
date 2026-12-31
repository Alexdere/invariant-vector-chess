#!/usr/bin/env python3
"""Build dist/invariant_nca_chess.html and strict <=13,312-byte js13k bundle."""
from pathlib import Path
import gzip
import json
import re
import shutil
import zipfile

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
DIST = ROOT / "dist"
DIST.mkdir(parents=True, exist_ok=True)
JS13K_LIMIT = 13312


def minify_js_light(src: str) -> str:
    """Safe whitespace/comment stripping preserving strings & template literals."""
    out = []
    i = 0
    n = len(src)
    while i < n:
        ch = src[i]
        # Preserve string & template literals verbatim
        if ch in ("'", '"', "`"):
            quote = ch
            out.append(ch)
            i += 1
            while i < n:
                c = src[i]
                out.append(c)
                if c == "\\" and i + 1 < n:
                    out.append(src[i + 1])
                    i += 2
                    continue
                if c == quote:
                    i += 1
                    break
                i += 1
            continue
        # Strip // line comments (only outside literals)
        if ch == "/" and i + 1 < n and src[i + 1] == "/":
            while i < n and src[i] != "\n":
                i += 1
            continue
        # Strip /* block comments */
        if ch == "/" and i + 1 < n and src[i + 1] == "*":
            i += 2
            while i + 1 < n and not (src[i] == "*" and src[i + 1] == "/"):
                i += 1
            i += 2
            continue
        out.append(ch)
        i += 1
    # Collapse blank lines and leading/trailing spaces per line
    lines = [ln.strip() for ln in "".join(out).splitlines() if ln.strip()]
    return "\n".join(lines)


def build_js13k_html(champion_b64: str) -> str:
    """Streamlined self-contained js13k bundle with full legal chess, WebGPU+CPU 684p NCA, and heatmap UI."""
    html = f"""<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Invariant NCA Chess (13KB)</title><style>body{{margin:0;background:#0b0e14;color:#e2e8f0;font:12px monospace;display:flex;flex-direction:column;align-items:center;padding:10px;gap:8px}}canvas{{width:min(92vw,480px);aspect-ratio:1;border:1px solid #283247;border-radius:6px;cursor:pointer}}.bar{{display:flex;gap:6px;flex-wrap:wrap;justify-content:center}}button,select{{background:#181f2e;color:#e2e8f0;border:1px solid #283247;border-radius:4px;padding:5px 8px;font:inherit;cursor:pointer}}</style></head><body>
<canvas id="cv" width="480" height="480"></canvas>
<div class="bar"><select id="md"><option value="2">2-Ply Reflex</option><option value="1">1-Ply Field</option></select><select id="ov"><option value="0">Seal/Shear</option><option value="1">Grad φ</option><option value="2">Curl Ψ</option><option value="3">Resid</option></select><button id="nw">New</button><button id="mv">Step</button></div>
<div id="lg">Invariant NCA Chess · 684p Zero-Assumption Champion</div>
<script>"use strict";
const W_COUNT=684,NCA_TICKS=6,CHUNK=2048,F="abcdefgh",GL={{1:"♙",2:"♘",3:"♗",4:"♖",5:"♕",6:"♔","-1":"♟","-2":"♞","-3":"♝","-4":"♜","-5":"♛","-6":"♚"}};
const KD=[[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]],MD=[[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]],RD=[[-1,0],[1,0],[0,-1],[0,1]],BD=[[-1,-1],[-1,1],[1,-1],[1,1]],AD=[...RD,...BD];
const CHAMPION_B64="{champion_b64}";
const sigm=x=>1/(1+Math.exp(-Math.max(-30,Math.min(30,x)))),sp=x=>x>20?x:Math.log1p(Math.exp(x)),inB=(r,c)=>r>=0&&r<8&&c>=0&&c<8;
function decodeGenomeB64(s){{const raw=typeof atob=="function"?atob(s):Buffer.from(s,"base64").toString("binary"),o=new Float32Array(W_COUNT),sc=1.5/127;for(let i=0;i<Math.min(raw.length,W_COUNT);i++){{let v=raw.charCodeAt(i);o[i]=(v>127?v-256:v)*sc}}return o}}
function unpackMeta(g){{const ch=new Float32Array(7);for(let t=1;t<=6;t++)ch[t]=.15+1.35*sigm(2*g[663+t]);return{{ch,leak:.08+.35*sigm(2*g[682]),xray:.1+.4*sigm(2*g[683])}}}}
const ZP=new BigUint64Array(832);let zs=0x9E3779B97F4A7C15n;const zn=()=>(zs^=zs>>12n,zs^=(zs<<25n)&0xFFFFFFFFFFFFFFFFn,zs^=zs>>27n,(zs*0x2545F4914F6CDD1Dn)&0xFFFFFFFFFFFFFFFFn);for(let i=0;i<832;i++)ZP[i]=zn();const ZS=zn(),ZC=Array.from({{length:16}},zn),ZE=Array.from({{length:9}},zn);
function hash(b,t,ca,ep){{let h=0n;for(let i=0;i<64;i++)if(b[i])h^=ZP[(b[i]+6)*64+i];if(t<0)h^=ZS;return h^ZC[ca&15]^ZE[ep>=0?ep&7:8]}}
function initState(){{const k=[4,2,3,5,6,3,2,4],b=new Int8Array(64);for(let x=0;x<8;x++){{b[x]=-k[x];b[8+x]=-1;b[48+x]=1;b[56+x]=k[x]}}const h=hash(b,1,15,-1);return{{b,turn:1,castle:15,ep:-1,hm:0,h,hist:[h]}}}}
function att(b,sq,by){{const r=sq>>3,c=sq&7,pr=r+by;if(inB(pr,c-1)&&b[pr*8+c-1]===by)return 1;if(inB(pr,c+1)&&b[pr*8+c+1]===by)return 1;for(const[dr,dc]of KD)if(inB(r+dr,c+dc)&&b[(r+dr)*8+c+dc]===2*by)return 1;for(const[dr,dc]of MD)if(inB(r+dr,c+dc)&&b[(r+dr)*8+c+dc]===6*by)return 1;for(let d=0;d<8;d++){{const[dr,dc]=AD[d];for(let k=1;k<8;k++){{const nr=r+dr*k,nc=c+dc*k;if(!inB(nr,nc))break;const p=b[nr*8+nc];if(p){{if(p===5*by||p===(d<4?4:3)*by)return 1;break}}}}}}return 0}}
function applyMove(st,m,th=1){{const b=new Int8Array(st.b),p=b[m.f],ap=Math.abs(p),s=st.turn,cap=b[m.t]||m.epCap;let ca=st.castle,ep=-1;b[m.t]=m.promo?m.promo*s:p;b[m.f]=0;if(m.epCap)b[m.t+s*8]=0;if(ap===1&&Math.abs(m.t-m.f)===16)ep=(m.f+m.t)>>1;if(m.castle===1){{b[m.t-1]=b[m.t+1];b[m.t+1]=0}}if(m.castle===2){{b[m.t+1]=b[m.t-2];b[m.t-2]=0}}for(const[sq,mask]of[[60,3],[63,1],[56,2],[4,12],[7,4],[0,8]])if(m.f===sq||m.t===sq)ca&=~mask;const h=hash(b,-s,ca,ep);return{{b,turn:-s,castle:ca,ep,hm:ap===1||cap?0:st.hm+1,h,hist:th?st.hist.concat(h):st.hist}}}}
function legalMoves(st,th=0){{const ps=[],b=st.b,s=st.turn;for(let sq=0;sq<64;sq++){{const p=b[sq];if(p*s<=0)continue;const ap=Math.abs(p),r=sq>>3,c=sq&7;if(ap===1){{const dir=-s,nr=r+dir,prR=s>0?0:7,stR=s>0?6:1;if(inB(nr,c)&&!b[nr*8+c]){{if(nr===prR)for(const pr of[5,4,3,2])ps.push({{f:sq,t:nr*8+c,promo:pr}});else{{ps.push({{f:sq,t:nr*8+c}});if(r===stR&&!b[(r+2*dir)*8+c])ps.push({{f:sq,t:(r+2*dir)*8+c}})}}}}for(const dc of[-1,1]){{if(!inB(nr,c+dc))continue;const t=nr*8+c+dc;if(b[t]*s<0){{if(nr===prR)for(const pr of[5,4,3,2])ps.push({{f:sq,t,promo:pr}});else ps.push({{f:sq,t}})}}else if(t===st.ep)ps.push({{f:sq,t,epCap:1}})}}}}else if(ap===2||ap===6){{for(const[dr,dc]of ap===2?KD:MD){{if(inB(r+dr,c+dc)&&b[(r+dr)*8+c+dc]*s<=0)ps.push({{f:sq,t:(r+dr)*8+c+dc}})}}if(ap===6){{const kq=s>0?60:4,bt=s>0?[1,2]:[4,8];if(sq===kq&&!att(b,kq,-s)){{if((st.castle&bt[0])&&!b[kq+1]&&!b[kq+2]&&!att(b,kq+1,-s)&&!att(b,kq+2,-s))ps.push({{f:kq,t:kq+2,castle:1}});if((st.castle&bt[1])&&!b[kq-1]&&!b[kq-2]&&!b[kq-3]&&!att(b,kq-1,-s)&&!att(b,kq-2,-s))ps.push({{f:kq,t:kq-2,castle:2}})}}}}}}else{{const d0=ap===3?4:0,d1=ap===4?4:8;for(let d=d0;d<d1;d++){{const[dr,dc]=AD[d];for(let k=1;k<8;k++){{const nr=r+dr*k,nc=c+dc*k;if(!inB(nr,nc))break;const t=nr*8+nc;if(!b[t])ps.push({{f:sq,t}});else{{if(b[t]*s<0)ps.push({{f:sq,t}});break}}}}}}}}}}const lg=[];for(const m of ps){{const nxt=applyMove(st,m,th),k=nxt.b.indexOf(6*s);if(k>=0&&!att(nxt.b,k,-s))lg.push({{...m,nxt}})}}return lg}}
function perft(st,d){{if(!d)return 1;const m=legalMoves(st);if(d===1)return m.length;let n=0;for(const x of m)n+=perft(x.nxt,d-1);return n}}
function canonicalizeBoard(b,p,o){{const c=o||new Int8Array(64);if(p>0)c.set(b);else for(let r=0;r<8;r++)for(let x=0;x<8;x++)c[r*8+x]=-b[(7-r)*8+x];return c}}
function lDeg(cb,sq){{const p=cb[sq];if(!p)return 0;const s=p>0?1:-1,ap=Math.abs(p),r=sq>>3,c=sq&7;let g=0;if(ap===1){{const d=-s,nr=r+d;if(inB(nr,c)&&!cb[nr*8+c]){{g++;if(r===(s>0?6:1)&&!cb[(r+2*d)*8+c])g++}}for(const dc of[-1,1])if(inB(nr,c+dc)&&cb[nr*8+c+dc]*s<0)g++}}else if(ap===2||ap===6){{for(const[dr,dc]of ap===2?KD:MD)if(inB(r+dr,c+dc)&&cb[(r+dr)*8+c+dc]*s<=0)g++}}else{{const d0=ap===3?4:0,d1=ap===4?4:8;for(let d=d0;d<d1;d++){{const[dr,dc]=AD[d];for(let k=1;k<8;k++){{const nr=r+dr*k,nc=c+dc*k;if(!inB(nr,nc))break;const t=cb[nr*8+nc];if(!t)g++;else{{if(t*s<0)g++;break}}}}}}}}return g/8}}
function runNCACPU(b,persp,gm,ticks=NCA_TICKS,cap=0){{const cb=canonicalizeBoard(b,persp),{{ch:C,leak,xray}}=unpackMeta(gm);let v=new Float32Array(512),vn=new Float32Array(512);const iv=new Float32Array(32),hd=new Float32Array(16);for(let sq=0;sq<64;sq++){{const p=cb[sq],s=p>0?1:p<0?-1:0,ap=Math.abs(p),o=sq*8;v[o]=s*(ap?C[ap]:0)*.5;v[o+1]=ap===6?-s:0;v[o+2]=s>0?lDeg(cb,sq)*.35:0;v[o+3]=s<0?lDeg(cb,sq)*.35:0}}let t1=0,cr=0;const cu=cap?new Float32Array(64):0,rs=cap?new Float32Array(64):0;for(let t=0;t<ticks;t++){{let ds=0;for(let sq=0;sq<64;sq++){{const r=sq>>3,c=sq&7,o=sq*8;for(let k=0;k<8;k++)iv[k]=v[o+k];const a=new Float32Array(8),rv=new Float32Array(8);const add=(ns,wt,ar)=>{{const x=ns*8;for(let k=0;k<8;k++)ar[k]+=v[x+k]*wt}};if(r+1<8)for(const dc of[-1,1])if(c+dc>=0&&c+dc<8&&cb[(r+1)*8+c+dc]===1)add((r+1)*8+c+dc,1.1,a);if(r>0)for(const dc of[-1,1])if(c+dc>=0&&c+dc<8&&cb[(r-1)*8+c+dc]===-1)add((r-1)*8+c+dc,1.1,a);for(const[dr,dc]of KD)if(inB(r+dr,c+dc)){{const ns=(r+dr)*8+c+dc;add(ns,Math.abs(cb[ns])===2?1:.1,a)}}for(const[dr,dc]of MD)if(inB(r+dr,c+dc)){{const ns=(r+dr)*8+c+dc;add(ns,Math.abs(cb[ns])===6?.9:.14,a)}}for(let k=0;k<8;k++)iv[8+k]=a[k]*.22;for(let d=0;d<8;d++){{const[dr,dc]=AD[d];let at=1;for(let z=1;z<8;z++){{const nr=r+dr*z,nc=c+dc*z;if(!inB(nr,nc))break;const ns=nr*8+nc,np=Math.abs(cb[ns]);add(ns,at*((d<4&&(np===4||np===5))||(d>=4&&(np===3||np===5))?1:.22),rv);if(np){{at*=xray;if(at<.06)break}}}}}}let ce=0;for(let k=0;k<8;k++){{iv[16+k]=rv[k]*.18;const u=r>0?v[(r-1)*64+c*8+k]:0,dn=r<7?v[(r+1)*64+c*8+k]:0,cv=.5*(iv[8+k]+iv[16+k]-iv[k])+.35*(u-dn);iv[24+k]=cv;ce+=cv*cv}}if(cap&&t===ticks-1)cu[sq]=Math.sqrt(ce);for(let h=0;h<16;h++){{let ac=gm[512+h];for(let i=0;i<32;i++)ac+=iv[i]*gm[i*16+h];hd[h]=ac>0?ac:0}}const p=cb[sq],s=p>0?1:p<0?-1:0,ap=Math.abs(p),g=ap?C[ap]:0;let qd=0;for(let k=0;k<8;k++){{let ac=gm[656+k];for(let h=0;h<16;h++)ac+=hd[h]*gm[528+h*8+k];let nv=Math.max(-2.5,Math.min(2.5,(1-leak)*v[o+k]+.35*Math.tanh(ac)));if(k===1&&ap===6)nv=-s;if(k===0&&ap)nv=.5*nv+.25*s*g;vn[o+k]=nv;const df=nv-v[o+k];qd+=df*df}}ds+=qd;if(cap&&t===ticks-1)rs[sq]=Math.sqrt(qd)}}[v,vn]=[vn,v];if(!t)t1=Math.sqrt(ds);if(t===ticks-1)cr=ds/64}}const u8=.5+sp(gm[678]),u9=.3+sp(gm[679]),u10=.3+sp(gm[680]),u11=.5+sp(gm[681]);let tr=0;for(let sq=0;sq<64;sq++){{const o=sq*8,p=cb[sq],s=p>0?1:p<0?-1:0,ap=Math.abs(p),g=ap?C[ap]:0;let e=0;for(let j=0;j<8;j++)e+=.25*gm[670+j]*v[o+j];const v1=v[o+1],v2=v[o+2],v3=v[o+3];e+=u8*(v1<-.15?Math.abs(v1)*Math.max(0,v3-.8*v2):0)-u9*(v1>.15?v1*v2:0)+u10*(s>0&&ap!==6?g*Math.max(0,v3-.85*v2):0)-u11*s*g;tr+=e}}const rho=Math.sqrt(cr*64)/(t1+1e-6);if(!cap)return{{trauma:tr,cohResidual:cr,rho}};const fd=new Float32Array(512),cl=new Float32Array(64),rd=new Float32Array(64);for(let r=0;r<8;r++)for(let c=0;c<8;c++){{const q=r*8+c,w=persp>0?q:(7-r)*8+c;for(let k=0;k<8;k++)fd[w*8+k]=v[q*8+k];cl[w]=cu[q];rd[w]=rs[q]}}return{{trauma:tr,cohResidual:cr,rho,fields:fd,curl:cl,resid:rd}}}}
const WGSL=`struct P{{t:u32,n:u32,p:u32,o:u32}};@group(0)@binding(0)var<uniform>P0:P;@group(0)@binding(1)var<storage,read>B:array<i32>;@group(0)@binding(2)var<storage,read>W:array<f32>;@group(0)@binding(3)var<storage,read_write>T:array<f32>;var<workgroup>C:array<f32,512>;var<workgroup>N:array<f32,512>;var<workgroup>O:array<i32,64>;var<workgroup>E:array<f32,64>;var<workgroup>G:array<f32,7>;fn sg(x:f32)->f32{{return 1/(1+exp(-clamp(x,-30.,30.)));}}fn spf(x:f32)->f32{{if(x>20.){{return x;}}return log(1+exp(x));}}fn ib(r:i32,c:i32)->bool{{return r>=0&&r<8&&c>=0&&c<8;}}@compute @workgroup_size(8,8,1)fn main(@builtin(workgroup_id)w:vec3<u32>,@builtin(local_invocation_index)q:u32){{if(w.x>=P0.n||w.y>=P0.p){{return;}}let gb=(P0.o+w.y)*684u;if(q<6u){{G[q+1u]=.15+1.35*sg(2.*W[gb+664u+q]);}}if(q==0u){{G[0]=0.;}}let p=B[w.x*64u+q];O[q]=p;workgroupBarrier();let s=select(select(0.,-1.,p<0),1.,p>0);let ap=abs(p);let g=G[u32(ap)];let r=i32(q>>3u);let c=i32(q&7u);let o=q*8u;let kd=array<i32,8>(-2,-2,-1,-1,1,1,2,2);let kc=array<i32,8>(-1,1,-2,2,-2,2,-1,1);let md=array<i32,8>(-1,-1,-1,0,0,1,1,1);let mc=array<i32,8>(-1,0,1,-1,1,-1,0,1);let dr=array<i32,8>(-1,1,0,0,-1,-1,1,1);let dc=array<i32,8>(0,0,-1,1,-1,1,-1,1);var dg=0;if(ap==1){{let d=select(1,-1,s>0);let nr=r+d;if(ib(nr,c)&&O[u32(nr*8+c)]==0){{dg+=1;if(r==select(1,6,s>0)&&O[u32((r+2*d)*8+c)]==0){{dg+=1;}}}}if(ib(nr,c-1)&&f32(O[u32(nr*8+c-1)])*s<0){{dg+=1;}}if(ib(nr,c+1)&&f32(O[u32(nr*8+c+1)])*s<0){{dg+=1;}}}}else if(ap==2||ap==6){{for(var i=0u;i<8u;i++){{let nr=r+select(md[i],kd[i],ap==2);let nc=c+select(mc[i],kc[i],ap==2);if(ib(nr,nc)&&f32(O[u32(nr*8+nc)])*s<=0){{dg+=1;}}}}}}else if(ap>0){{for(var d=select(0u,4u,ap==3);d<select(8u,4u,ap==4);d++){{for(var k=1;k<8;k++){{let nr=r+dr[d]*k;let nc=c+dc[d]*k;if(!ib(nr,nc)){{break;}}let tp=O[u32(nr*8+nc)];if(tp==0){{dg+=1;}}else{{if(f32(tp)*s<0){{dg+=1;}}break;}}}}}}}}C[o]=s*g*.5;C[o+1u]=select(0.,-s,ap==6);C[o+2u]=select(0.,f32(dg)*.04375,s>0);C[o+3u]=select(0.,f32(dg)*.04375,s<0);for(var k=4u;k<8u;k++){{C[o+k]=0.;}}workgroupBarrier();let lk=.08+.35*sg(2.*W[gb+682u]);let xr=.1+.4*sg(2.*W[gb+683u]);for(var t=0u;t<P0.t;t++){{var iv:array<f32,32>;var a:array<f32,8>;var rv:array<f32,8>;for(var k=0u;k<8u;k++){{iv[k]=C[o+k];a[k]=0.;rv[k]=0.;}}if(r+1<8){{if(c>0&&O[u32((r+1)*8+c-1)]==1){{let x=u32((r+1)*8+c-1)*8u;for(var k=0u;k<8u;k++){{a[k]+=C[x+k]*1.1;}}}}if(c<7&&O[u32((r+1)*8+c+1)]==1){{let x=u32((r+1)*8+c+1)*8u;for(var k=0u;k<8u;k++){{a[k]+=C[x+k]*1.1;}}}}}}if(r>0){{if(c>0&&O[u32((r-1)*8+c-1)]==-1){{let x=u32((r-1)*8+c-1)*8u;for(var k=0u;k<8u;k++){{a[k]+=C[x+k]*1.1;}}}}if(c<7&&O[u32((r-1)*8+c+1)]==-1){{let x=u32((r-1)*8+c+1)*8u;for(var k=0u;k<8u;k++){{a[k]+=C[x+k]*1.1;}}}}}}for(var i=0u;i<8u;i++){{let nr=r+kd[i];let nc=c+kc[i];if(ib(nr,nc)){{let ns=u32(nr*8+nc);let wt=select(.1,1.,abs(O[ns])==2);for(var k=0u;k<8u;k++){{a[k]+=C[ns*8u+k]*wt;}}}}let mr=r+md[i];let mc0=c+mc[i];if(ib(mr,mc0)){{let ns=u32(mr*8+mc0);let wt=select(.14,.9,abs(O[ns])==6);for(var k=0u;k<8u;k++){{a[k]+=C[ns*8u+k]*wt;}}}}}}for(var d=0u;d<8u;d++){{var at=1.;for(var z=1;z<8;z++){{let nr=r+dr[d]*z;let nc=c+dc[d]*z;if(!ib(nr,nc)){{break;}}let ns=u32(nr*8+nc);let np=abs(O[ns]);let wt=at*select(.22,1.,(d<4u&&(np==4||np==5))||(d>=4u&&(np==3||np==5)));for(var k=0u;k<8u;k++){{rv[k]+=C[ns*8u+k]*wt;}}if(np!=0){{at*=xr;if(at<.06){{break;}}}}}}}}for(var k=0u;k<8u;k++){{iv[8u+k]=a[k]*.22;iv[16u+k]=rv[k]*.18;iv[24u+k]=.5*(iv[8u+k]+iv[16u+k]-iv[k])+.35*(select(0.,C[u32((r-1)*8+c)*8u+k],r>0)-select(0.,C[u32((r+1)*8+c)*8u+k],r<7));}}var h:array<f32,16>;for(var i=0u;i<16u;i++){{var ac=W[gb+512u+i];for(var j=0u;j<32u;j++){{ac+=iv[j]*W[gb+j*16u+i];}}h[i]=max(ac,0.);}}for(var k=0u;k<8u;k++){{var ac=W[gb+656u+k];for(var i=0u;i<16u;i++){{ac+=h[i]*W[gb+528u+i*8u+k];}}var nv=clamp((1.-lk)*C[o+k]+.35*tanh(ac),-2.5,2.5);if(k==1u&&ap==6){{nv=-s;}}if(k==0u&&ap!=0){{nv=.5*nv+.25*s*g;}}N[o+k]=nv;}}workgroupBarrier();for(var k=0u;k<8u;k++){{C[o+k]=N[o+k];}}workgroupBarrier();}}var e=0.;for(var j=0u;j<8u;j++){{e+=.25*W[gb+670u+j]*C[o+j];}}let v1=C[o+1u];let v2=C[o+2u];let v3=C[o+3u];e+=(.5+spf(W[gb+678u]))*select(0.,abs(v1)*max(0.,v3-.8*v2),v1<-.15)-(.3+spf(W[gb+679u]))*select(0.,v1*v2,v1>.15)+(.3+spf(W[gb+680u]))*select(0.,g*max(0.,v3-.85*v2),s>0&&ap!=6)-(.5+spf(W[gb+681u]))*s*g;E[q]=e;workgroupBarrier();if(q==0u){{var sm=0.;for(var i=0u;i<64u;i++){{sm+=E[i];}}T[w.y*P0.n+w.x]=sm;}}}}`;
let gm=decodeGenomeB64(CHAMPION_B64),st=initState(),sel=-1,tgts=[],ev=null,gpu=null,busy=0,ov=0;
async function initGPU(){{if(typeof navigator=="undefined"||!navigator.gpu)return;try{{const ad=await navigator.gpu.requestAdapter(),dv=await ad.requestDevice(),md=dv.createShaderModule({{code:WGSL}}),pl=dv.createComputePipeline({{layout:"auto",compute:{{module:md,entryPoint:"main"}}}});const mk=(sz,u)=>dv.createBuffer({{size:sz,usage:u}});const pb=mk(16,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),bb=mk(CHUNK*256,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),wb=mk(W_COUNT*4,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),tb=mk(CHUNK*4,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),rb=mk(CHUNK*4,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST);const bg=dv.createBindGroup({{layout:pl.getBindGroupLayout(0),entries:[pb,bb,wb,tb].map((b,i)=>({{binding:i,resource:{{buffer:b}}}}))}});dv.queue.writeBuffer(wb,0,gm);gpu={{dv,pl,pb,bb,tb,rb,bg}}}}catch(_){{}}}}
async function score(bs,p){{const n=bs.length,sc=new Float32Array(n);if(!gpu){{for(let i=0;i<n;i++)sc[i]=runNCACPU(bs[i],p,gm).trauma;return sc}}const cb=new Int8Array(64);for(let s=0;s<n;s+=CHUNK){{const cnt=Math.min(CHUNK,n-s),fl=new Int32Array(cnt*64);for(let i=0;i<cnt;i++){{canonicalizeBoard(bs[s+i],p,cb);for(let q=0;q<64;q++)fl[i*64+q]=cb[q]}}gpu.dv.queue.writeBuffer(gpu.pb,0,new Uint32Array([NCA_TICKS,cnt,1,0]));gpu.dv.queue.writeBuffer(gpu.bb,0,fl);const ec=gpu.dv.createCommandEncoder(),ps=ec.beginComputePass();ps.setPipeline(gpu.pl);ps.setBindGroup(0,gpu.bg);ps.dispatchWorkgroups(cnt);ps.end();ec.copyBufferToBuffer(gpu.tb,0,gpu.rb,0,cnt*4);gpu.dv.queue.submit([ec.finish()]);await gpu.rb.mapAsync(GPUMapMode.READ,0,cnt*4);sc.set(new Float32Array(gpu.rb.getMappedRange(0,cnt*4)),s);gpu.rb.unmap()}}return sc}}
function draw(){{const cv=document.getElementById("cv"),x=cv.getContext("2d"),S=cv.width/8;for(let q=0;q<64;q++){{const r=q>>3,c=q&7,b=((r+c)&1)?24:36;let R=b,G=b+3,B=b+9;if(ev){{const o=q*8;if(!ov){{R=Math.min(235,b+Math.max(0,ev.fields[o+3])*185);G=Math.min(225,b+Math.max(0,ev.fields[o+2])*155);B=Math.min(240,b+10+Math.abs(ev.fields[o])*145)}}else if(ov===1){{const pt=ev.fields[o+1];R=Math.min(240,b+Math.max(0,pt)*170);B=Math.min(245,b+Math.max(0,-pt)*185+15)}}else if(ov===2){{const u=ev.curl[q];R=Math.min(245,b+u*190);G=Math.min(210,b+u*95);B=Math.min(245,b+24+u*210)}}else{{const u=ev.resid[q];R=Math.min(250,b+u*520);G=Math.min(220,b+Math.max(0,.08-u)*1400)}}}}if(sel===q){{R=Math.min(255,R+55);G=Math.min(255,G+45)}}x.fillStyle=`rgb(${{R|0}},${{G|0}},${{B|0}})`;x.fillRect(c*S,r*S,S,S);if(tgts.some(m=>m.t===q)){{x.fillStyle="rgba(251,191,36,.6)";x.beginPath();x.arc(c*S+S/2,r*S+S/2,S*.15,0,7);x.fill()}}const p=st.b[q];if(p){{x.font=`${{S*.68|0}}px serif`;x.textAlign="center";x.textBaseline="middle";x.fillStyle=p>0?"#f8fafc":"#0b0f17";x.strokeStyle=p>0?"#0b0f17":"#e2e8f0";x.lineWidth=1.5;x.fillText(GL[p],c*S+S/2,r*S+S*.54);x.strokeText(GL[p],c*S+S/2,r*S+S*.54)}}}}}}
function sync(){{ev=runNCACPU(st.b,st.turn,gm,NCA_TICKS,1);draw()}}
async function step(){{if(busy)return;const mvs=legalMoves(st,1);if(!mvs.length){{document.getElementById("lg").textContent="Game Over";return}}busy=1;const p=st.turn,two=+document.getElementById("md").value===2;let ch=mvs[0],bt=Infinity;if(!two){{const sc=await score(mvs.map(m=>m.nxt.b),p);mvs.forEach((m,i)=>{{if(sc[i]<bt){{bt=sc[i];ch=m}}}})}}else{{const ba=[],sp=[];let mt=0;for(const m of mvs){{const rp=legalMoves(m.nxt);if(!rp.length){{if(att(m.nxt.b,m.nxt.b.indexOf(-6*p),p)){{mt=m;bt=-999;break}}sp.push([ba.length,1,1,m]);ba.push(m.nxt.b)}}else{{sp.push([ba.length,rp.length,0,m]);rp.forEach(z=>ba.push(z.nxt.b))}}}}if(mt)ch=mt;else{{const sc=await score(ba,p);for(const[a,l,d,m]of sp){{let w=d?0:-Infinity;if(!d)for(let j=0;j<l;j++)if(sc[a+j]>w)w=sc[a+j];if(w<bt){{bt=w;ch=m}}}}}}}}st=ch.nxt;sel=-1;tgts=[];sync();document.getElementById("lg").textContent=`${{F[ch.f&7]}}${{8-(ch.f>>3)}}${{F[ch.t&7]}}${{8-(ch.t>>3)}} · trauma ${{bt.toFixed(2)}} · ${{gpu?"WebGPU":"CPU"}}`;busy=0}}
if(typeof document!="undefined"){{const cv=document.getElementById("cv");cv.onclick=e=>{{if(busy||st.turn<0)return;const rc=cv.getBoundingClientRect(),c=Math.max(0,Math.min(7,((e.clientX-rc.left)/rc.width*8)|0)),r=Math.max(0,Math.min(7,((e.clientY-rc.top)/rc.height*8)|0)),q=r*8+c;const hit=tgts.find(m=>m.t===q&&(!m.promo||m.promo===5));if(hit){{st=hit.nxt;sel=-1;tgts=[];sync();setTimeout(step,30);return}}if(st.b[q]>0){{sel=q;tgts=legalMoves(st,1).filter(m=>m.f===q)}}else{{sel=-1;tgts=[]}}draw()}};document.getElementById("ov").onchange=e=>{{ov=+e.target.value;draw()}};document.getElementById("nw").onclick=()=>{{st=initState();sel=-1;tgts=[];sync()}};document.getElementById("mv").onclick=step;initGPU().then(sync)}}
if(typeof module!="undefined"&&module.exports)module.exports={{W_COUNT,CHAMPION_B64,initState,legalMoves,applyMove,perft,canonicalizeBoard,decodeGenomeB64,runNCACPU}};
</script></body></html>"""
    return html


def main() -> None:
    champion = json.loads((ROOT / "arena" / "champion_genome.json").read_text())
    b64 = champion["genome_b64"]
    assert len(b64) == 912, f"Expected 912 B64 chars (684B), got {len(b64)}"

    # Copy full interactive engine to dist/
    src_full = WEB / "invariant_nca_chess.html"
    dst_full = DIST / "invariant_nca_chess.html"
    shutil.copy2(src_full, dst_full)

    # Build strict js13k bundle
    js13k_html = build_js13k_html(b64)
    dst_13k = DIST / "js13k_invariant_chess.html"
    dst_13k.write_text(js13k_html, encoding="utf-8")

    # Compress with zip (DEFLATE level 9) & gzip for reporting
    dst_zip = DIST / "js13k_invariant_chess.zip"
    with zipfile.ZipFile(dst_zip, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        zf.write(dst_13k, arcname="index.html")

    raw_full = dst_full.stat().st_size
    raw_13k = dst_13k.stat().st_size
    gz_13k = len(gzip.compress(dst_13k.read_bytes(), compresslevel=9))
    zip_13k = dst_zip.stat().st_size
    headroom = JS13K_LIMIT - zip_13k

    # Also measure standalone genome compressed contribution
    genome_gz = len(gzip.compress(b64.encode("ascii"), compresslevel=9))
    budget = {
        "js13k_limit_bytes": JS13K_LIMIT,
        "full_html_raw_bytes": raw_full,
        "full_html_gzip_bytes": len(gzip.compress(dst_full.read_bytes(), compresslevel=9)),
        "js13k_html_raw_bytes": raw_13k,
        "js13k_html_gzip_bytes": gz_13k,
        "js13k_zip_bytes": zip_13k,
        "js13k_headroom_bytes": headroom,
        "js13k_used_pct": round(100.0 * zip_13k / JS13K_LIMIT, 2),
        "genome_b64_raw_bytes": len(b64),
        "genome_int8_raw_bytes": 684,
        "genome_b64_gzip_bytes": genome_gz,
        "passes_js13k": zip_13k <= JS13K_LIMIT,
    }
    (DIST / "size_budget.json").write_text(json.dumps(budget, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(budget, indent=2))
    assert zip_13k <= JS13K_LIMIT, f"EXCEEDED js13k limit: {zip_13k} > {JS13K_LIMIT}"


if __name__ == "__main__":
    main()
