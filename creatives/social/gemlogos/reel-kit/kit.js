// time -> picture. Everything on screen is a plain function of t (seconds)
const $=i=>document.getElementById(i),cl=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),P=(t,a,b)=>cl((t-a)/(b-a));
const out=x=>1-Math.pow(1-x,4),io=x=>x<.5?8*x*x*x*x:1-Math.pow(-2*x+2,4)/2,mix=(a,b,k)=>a+(b-a)*k;
// keys: [[time,value],...], eased between
function key(t,k,e=io){if(t<=k[0][0])return k[0][1];for(let i=1;i<k.length;i++)if(t<=k[i][0])return mix(k[i-1][1],k[i][1],e(P(t,k[i-1][0],k[i][0])));return k.at(-1)[1]}
function words(el,t,a,b){const w=el.children;const o=P(t,b-.18,b);el.style.visibility=t>=a&&t<b?'visible':'hidden';for(let i=0;i<w.length;i++){const p=out(P(t,a+i*.07,a+i*.07+.38));w[i].firstChild.style.transform=`translateY(${(1-p)*108-o*0}%)`;}el.style.opacity=1-o}
const split=(el)=>{el.innerHTML=el.innerHTML.split('|').map(l=>l.split(' ').map(w=>`<b><i>${w}</i></b>`).join(' ')).join('<br>');[...el.querySelectorAll('br')].forEach(b=>b.remove);};
