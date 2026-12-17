export function duration(ms){
 const cs=Math.floor(Math.max(0,ms)/10), sec=Math.floor(cs/100), h=Math.floor(sec/3600), m=Math.floor(sec%3600/60);
 return (h?h+'時間':'')+(h||m?m+'分':'')+(sec%60)+'.'+String(cs%100).padStart(2,'0')+'秒';
}
export function jstDay(ms){return new Date(ms+9*3600000).toISOString().slice(0,10)}
export function shareText(ms,rank,url){return `${duration(ms)}を無駄にしました。\n\n今回の世界順位：${rank}位相当\n\n世界で${rank}番目に何もしていない人間に相当します。\n\n#何も起きないゲーム\n\n${url}`}
