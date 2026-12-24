// Read-only monitoring. No cookies, user data, synthetic listings or form submissions.
const origin='https://holyhub-marketplace.matthewjeanty6.chatgpt.site';
for(const route of ['/api/health','/','/products','/businesses','/events','/privacy']){
  const response=await fetch(origin+route,{signal:AbortSignal.timeout(20000),redirect:'error'});
  if(response.status!==200)throw new Error(`${route}: HTTP ${response.status}`);
  if(route==='/api/health'){
    const health=await response.json();
    if(health.ready!==true||health.payments!==false||health.identity!=='ChatGPT')throw new Error('Hosted health is not ready for the discovery release.');
  }
  console.log(`PASS ${route}`);
}
