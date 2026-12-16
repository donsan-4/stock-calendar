const S="https://donsan.goatcounter.com/api/v0", T=(process.env.GOATCOUNTER_TOKEN||"").trim();
const get=async(p,q)=>{await new Promise(s=>setTimeout(s,1500));const u=new URL(S+p);Object.entries(q).forEach(([k,v])=>u.searchParams.set(k,v));const r=await fetch(u,{headers:{Authorization:"Bearer "+T}});const t=await r.text();return [r.status,t];};
const q={start:"2026-11-30T15:00:00.000Z",end:"2026-12-01T14:59:59.000Z",daily:"true",limit:"100"};
let [s,t]=await get("/stats/hits",q); console.log("p1",s,t.slice(0,80)); const j=JSON.parse(t); console.log("n",j.hits.length,"more",j.more);
const ex=j.hits.map(h=>h.path_id).join(",");
[s,t]=await get("/stats/hits",{...q,exclude_paths:ex}); console.log("p2",s,t.slice(0,200));
const home=j.hits.find(h=>h.path==="/"); if(home){[s,t]=await get("/stats/hits/"+home.path_id,{start:q.start,end:q.end,limit:"100"}); console.log("refs",s,t.slice(0,120));}
