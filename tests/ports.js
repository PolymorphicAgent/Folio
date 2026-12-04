/* Free TCP ports for the test servers, so two lanes can run the suites at once.
   free(n) gives n distinct ports that were free a moment ago (asked of the system); with FOLIO_PORT set it gives
   FOLIO_PORT, FOLIO_PORT+1, ... instead. Use: const [a,b]=await require('../ports').free(2); */
'use strict';
const net=require('net');
const one=()=>new Promise((res,rej)=>{const s=net.createServer();s.unref();s.on('error',rej);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>res(p));});});
async function free(n){
  const base=parseInt(process.env.FOLIO_PORT||'',10);
  if(base>0) return Array.from({length:n},(_,i)=>base+i);
  const got=new Set();
  while(got.size<n) got.add(await one());
  return [...got];
}
module.exports={free};
