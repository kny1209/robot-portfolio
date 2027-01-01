// play the film only while it is on screen; open any picture at full size
const film=document.querySelector('.film'),still=matchMedia('(prefers-reduced-motion:reduce)').matches;
if(still)film.controls=true;else new IntersectionObserver(([e])=>e.isIntersecting?film.play().catch(()=>{}):film.pause()).observe(film);
const big=document.querySelector('#big');
document.querySelectorAll('.im').forEach(b=>{const i=b.querySelector('img');b.setAttribute('aria-label',i.alt+' 크게 보기');b.onclick=()=>{const g=big.querySelector('img');g.src=i.src;g.alt=i.alt;big.showModal()}});
big.onclick=e=>{if(e.target.tagName!=='IMG')big.close()};
