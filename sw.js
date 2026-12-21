/* Connmerck: service worker. Só guarda a "casca" do app para abrir rápido e mostrar aviso sem internet.
   Nunca guarda pedidos, login nem nada do servidor (supabase.co passa direto). */
var V='cm-v1',CASCA=['./','./index.html','./painel.html','./admin.html','./marketplace.html','./termos.html','./privacidade.html'];
self.addEventListener('install',function(e){e.waitUntil(caches.open(V).then(function(c){return Promise.all(CASCA.map(function(u){return c.add(u).catch(function(){})}))}).then(function(){return self.skipWaiting()}))});
self.addEventListener('activate',function(e){e.waitUntil(caches.keys().then(function(ks){return Promise.all(ks.filter(function(k){return k!==V}).map(function(k){return caches.delete(k)}))}).then(function(){return self.clients.claim()}))});
self.addEventListener('fetch',function(e){
  var r=e.request,u=new URL(r.url);
  if(r.method!=='GET'||u.origin!==location.origin)return;
  /* páginas: tenta a internet primeiro (sempre a versão nova); sem internet usa a cópia guardada */
  e.respondWith(fetch(r).then(function(res){
    if(res&&res.ok){var cp=res.clone();caches.open(V).then(function(c){c.put(r,cp)})}
    return res;
  }).catch(function(){return caches.match(r).then(function(m){return m||caches.match('./index.html')})}));
});
