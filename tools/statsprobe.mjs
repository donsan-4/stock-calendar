const S="https://donsan.goatcounter.com/api/v0", T=process.env.GOATCOUNTER_TOKEN;
console.log("token len", (T||"").length, "has ws", /\s/.test(T||""));
for (const p of ["/me","/stats/total","/stats/hits","/stats/hits?limit=5","/stats/hits?start=2026-12-14T15:00:00Z&end=2026-12-15T14:59:59Z&limit=5","/stats/hits?start=2026-12-14T15:00:00.000Z&end=2026-12-15T14:59:59.000Z&daily=true&limit=100","/paths?limit=3"]) {
  const r = await fetch(S+p,{headers:{Authorization:"Bearer "+(T||"").trim(),"Content-Type":"application/json"}});
  console.log(p, r.status, (await r.text()).slice(0,300).replace(/"(email|token)":"[^"]*"/g,'"$1":"x"'));
}
