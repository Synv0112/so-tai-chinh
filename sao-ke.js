/* Đọc sổ phụ (sao kê) PDF của Techcombank ngay trên thiết bị. Không gửi dữ liệu đi đâu. */
(function(g){
const AMT=/^-?[\d]{1,3}(,\d{3})*(\.\d+)?$/,DATE=/^\d{2}\/\d{2}\/\d{4}$/;
const num=s=>Number(s.replace(/,/g,""));
const ascii=s=>s.normalize("NFD").replace(/[̀-ͯ]/g,"").replace(/đ/g,"d").replace(/Đ/g,"D").toLowerCase();
async function parse(lib,buf){
  const doc=await lib.getDocument({data:new Uint8Array(buf),isEvalSupported:false}).promise;
  const pages=[];
  for(let p=1;p<=doc.numPages;p++){const pg=await doc.getPage(p),tc=await pg.getTextContent();
    pages.push(tc.items.filter(i=>i.str&&i.str.trim()).map(i=>{const t=i.transform,rot=Math.abs(t[0])<1e-6;
      return{p,s:i.str.trim(),r:rot?t[4]:-t[5],c:rot?t[5]:t[4],w:i.width}}))}
  const all=pages.flat(),find=re=>all.find(i=>re.test(i.s)),p1=pages[0]||[];
  const H={dt:find(/^Ngày giao dịch/),pt:find(/^Đối tác$/),bk:find(/^NH Đối tác$/),de:find(/^Diễn giải$/),rf:find(/^Số bút toán$/),db:find(/^Nợ TKTT$/),cr:find(/^Có TKTT$/)};
  if(Object.values(H).some(x=>!x))throw new Error("Không nhận ra mẫu sao kê. Hiện app đọc được sổ phụ PDF của Techcombank.");
  const sameRow=(a,b)=>a.p===b.p&&Math.abs(a.r-b.r)<4;
  const after=lbl=>{const l=p1.find(i=>lbl.test(i.s));if(!l)return"";const x=p1.filter(i=>i!==l&&sameRow(i,l)&&i.c>l.c).sort((a,b)=>a.c-b.c)[0];return x?x.s:""};
  const owner=after(/Customer name/),acct=after(/Account no/),from=after(/^Từ ngày/),to=after(/^Đến ngày/);
  const ob=find(/Opening balance/),obN=ob&&all.find(i=>i!==ob&&sameRow(i,ob)&&AMT.test(i.s));
  const eb=find(/Ending balance/),ebN=eb&&all.filter(i=>i!==eb&&sameRow(i,eb)&&AMT.test(i.s)).sort((a,b)=>b.c-a.c)[0];
  const m=h=>h.c+h.w/2,cut=(a,b)=>(m(a)+m(b))/2-4;
  const cols=[["pt",cut(H.dt,H.pt)],["bk",cut(H.pt,H.bk)],["de",cut(H.bk,H.de)],["rf",cut(H.de,H.rf)],["num",cut(H.rf,H.db)]];
  const colOf=c=>{let k=null;for(const [n,x] of cols)if(c>=x)k=n;return k};
  const rows=[];
  pages.forEach((items,pi)=>{
    const stop=items.find(i=>/Total volume|Cộng doanh số|Ending balance/.test(i.s));
    const head=pi===0?Math.max(H.db.r,ob?ob.r:-1e9):-1e9;
    const anchors=items.filter(i=>DATE.test(i.s)&&i.c<cols[0][1]&&i.r>head&&(!stop||i.r<stop.r-2)).sort((a,b)=>a.r-b.r);
    if(!anchors.length)return;
    const rs=anchors.map(a=>({date:a.s.split("/").reverse().join("-"),cells:{pt:[],bk:[],de:[],rf:[],num:[]}}));
    for(const i of items){if(anchors.includes(i)||i.r<=head||(stop&&i.r>=stop.r-2))continue;const k=colOf(i.c);if(!k)continue;
      let best=-1,bd=1e9;anchors.forEach((a,j)=>{const d=Math.abs(a.r-i.r);if(d<bd){bd=d;best=j}});if(bd>16)continue;rs[best].cells[k].push(i)}
    rows.push(...rs)});
  let prev=obN?num(obN.s):null;const out=[];
  for(const x of rows){const txt=k=>x.cells[k].sort((a,b)=>a.r-b.r||a.c-b.c).map(i=>i.s).join(" ").replace(/\s+/g," ").trim();
    const ns=x.cells.num.filter(i=>AMT.test(i.s)).sort((a,b)=>a.c-b.c);if(ns.length<2)continue;
    const bal=num(ns[ns.length-1].s),amtI=ns[ns.length-2],amt=num(amtI.s);
    let dir;if(prev!==null&&Math.abs(prev-amt-bal)<1)dir="out";else if(prev!==null&&Math.abs(prev+amt-bal)<1)dir="in";else dir=amtI.c<H.cr.c-20?"out":"in";
    prev=bal;const rf=txt("rf").replace(/\\.*$/,"");
    out.push({date:x.date,partner:txt("pt"),bank:txt("bk"),detail:txt("de"),ref:rf,amt,dir,bal,key:rf||("tcb-"+x.date+"-"+amt+"-"+bal)})}
  return{bank:"Techcombank",owner,acct,from,to,open:obN?num(obN.s):null,end:ebN?num(ebN.s):(out.length?out[out.length-1].bal:null),rows:out}}
/* gợi ý phân loại: trả về {k:"out"|"in"|"tr"|"loan"|"skip", c:danh mục} */
const RULES=[[/xang dau|petrolimex|pvoil|vetc|epass|gui xe|grab|xanh sm|taxi|be group|vexere|vietjet|vietnam airlines|bamboo/,"di"],
 [/\bcom\b|nha hang|quan an|an trua|an toi|an sang|\bbun\b|\bpho\b|cafe|ca phe|coffee|kfc|lotteria|jollibee|pizza|mcdonald|highlands|tra sua|banh|lau|bia/,"an"],
 [/tien dien|\bevn\b|tien nuoc|dich vu nuoc|dich vu dien|dien luc|cat dien|nap tien di dong|tra truoc|tra sau|internet|viettel|vnpt|fpt telecom|mobifone|vinaphone|truyen hinh|cuoc/,"hd"],
 [/hoc phi|truong|school|sach|fahasa/,"hoc"],[/benh vien|phong kham|nha thuoc|long chau|pharmacity|an khang/,"sk"],
 [/shopee|lazada|tiki|winmart|bach hoa|sieu thi|vinmart|coopmart|aeon|go!|mart/,"mua"],[/bao duong|rua xe|sua xe|bao hiem xe|dang kiem|honda|toyota|vinfast/,"xe"],
 [/thue nha|tien nha|tien phong/,"nha"],[/tien cong|vat lieu|xi mang|sat thep|gach|xay dung|tho xay/,"xd"],[/noi that|sua chua|dieu hoa/,"sua"],
 [/cgv|lotte cinema|netflix|spotify|youtube|karaoke|du lich|vinpearl|cat toc|spa|gym/,"gt"],[/bieu bo|bieu me|gui bo|gui me|dam hieu|dam cuoi|mung cuoi|dam gio/,"gd"],
 [/phi |phi$|fee|sms banking|phi quan ly|phi duy tri/,"tra"]];
const IN_RULES=[[/tra lai|lai tien gui|lai so du|interest/,"lai"],[/luong|salary|payroll/,"luong"],[/thuong|bonus/,"thuong"]];
function guess(r,owner,learned){const pt=ascii(r.partner),de=ascii(r.detail),t=pt+" "+de,key=pt||de.split(" ").slice(0,4).join(" ");
  if(learned&&learned[key])return{...learned[key],key};
  if(owner&&pt&&pt===ascii(owner))return{k:"tr",c:"",key};
  if(/m service|momo|zalopay|shopeepay|vnpay ewallet/.test(pt)&&/cashin|nap tien vao vi/.test(de))return{k:"tr",c:"",key};
  if(/\bvay\b|\bmuon\b|cho vay|tra no|hoan ung|tam ung|ung tien/.test(de))return{k:"loan",c:"",key};
  if(r.dir==="in"){for(const [re,c] of IN_RULES)if(re.test(t))return{k:"in",c,key};return{k:"in",c:"khac-thu",key}}
  for(const [re,c] of RULES)if(re.test(t))return{k:"out",c,key};return{k:"out",c:"khac",key}}
g.SaoKe={parse,guess,ascii};
})(typeof window!=="undefined"?window:globalThis);
