const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const num=v=>v==null||v===""?NaN:Number(v);
const fmt=(v,d=2)=>Number.isFinite(num(v))?num(v).toFixed(d):"—";
const pct=(v,d=2)=>Number.isFinite(num(v))?num(v).toFixed(d)+"%":"—";
const esc=v=>String(v??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const COLORS={same:"#9fb7d9",strict:"#8cb8ff",t6:"#b59cff",tbill:"#56d6a4",legacyTbill:"#76c9b0",full:"#ff7d89",gold:"#f3c76b",orange:"#ff9a72",muted:"#8594ab"};
const baseLayout={autosize:true,paper_bgcolor:"rgba(0,0,0,0)",plot_bgcolor:"rgba(0,0,0,0)",font:{color:"#cad5e7"},margin:{l:62,r:28,t:34,b:58},hovermode:"x unified",legend:{orientation:"h",y:1.14,x:0},dragmode:"pan",xaxis:{gridcolor:"#182235",automargin:true},yaxis:{gridcolor:"#182235",automargin:true}};
const plotCfg={responsive:true,displaylogo:false,displayModeBar:false,scrollZoom:true,doubleClick:"reset"};

function parseCSV(text){
  const rows=[];let row=[],cell="",q=false;
  for(let i=0;i<text.length;i++){const ch=text[i],n=text[i+1];
    if(ch==='"'&&q&&n==='"'){cell+='"';i++;continue}
    if(ch==='"'){q=!q;continue}
    if(ch===","&&!q){row.push(cell);cell="";continue}
    if((ch==="\n"||ch==="\r")&&!q){if(ch==="\r"&&n==="\n")i++;row.push(cell);cell="";if(row.some(x=>x!==""))rows.push(row);row=[];continue}
    cell+=ch;
  }
  if(cell||row.length){row.push(cell);rows.push(row)}
  if(rows.length<2)return[];
  const h=rows[0];
  return rows.slice(1).map(r=>Object.fromEntries(h.map((k,i)=>[k,r[i]??""])));
}
const csv=path=>fetch(path+"?ts="+Date.now(),{cache:"no-store"}).then(r=>r.text()).then(parseCSV);
const json=path=>fetch(path+"?ts="+Date.now(),{cache:"no-store"}).then(r=>r.json());
function metric(label,value,cls=""){return "<div class='metric'><span class='small'>"+esc(label)+"</span><b class='"+cls+"'>"+esc(value)+"</b></div>"}
function table(rows,cols){return "<table><thead><tr>"+cols.map(c=>"<th>"+c[0]+"</th>").join("")+"</tr></thead><tbody>"+rows.map(r=>"<tr>"+cols.map((c,i)=>"<td class='"+(i===0?"left":"")+"'>"+c[1](r)+"</td>").join("")+"</tr>").join("")+"</tbody></table>"}
function toISODate(v){
  if(v==null)return "";
  if(typeof v==="number")return new Date(v).toISOString().slice(0,10);
  const str=String(v);
  const m=str.match(/^\d{4}-\d{2}-\d{2}/);
  if(m)return m[0];
  const t=Date.parse(str);
  return Number.isFinite(t)?new Date(t).toISOString().slice(0,10):str.slice(0,10);
}
function nearestIndex(dates,date){
  const iso=toISODate(date),t=Date.parse(iso);let best=0,dist=Infinity;
  dates.forEach((d,i)=>{const z=Math.abs(Date.parse(d)-t);if(z<dist){dist=z;best=i}});
  return best;
}
function clampRange(dates,a,b,minPts=30){
  let lo=nearestIndex(dates,a),hi=nearestIndex(dates,b);if(lo>hi)[lo,hi]=[hi,lo];
  const need=Math.min(Math.max(2,minPts),dates.length);
  if(hi-lo+1<need){
    const mid=Math.round((lo+hi)/2);
    lo=Math.max(0,mid-Math.floor(need/2));
    hi=Math.min(dates.length-1,lo+need-1);
    lo=Math.max(0,hi-need+1);
  }
  return[dates[lo],dates[hi]];
}
function presetRange(dates,key){
  if(key==="ALL")return[dates[0],dates.at(-1)];
  const days={"1M":31,"3M":92,"6M":183,"12M":366,"3Y":1096,"5Y":1827}[key]||366;
  const start=new Date(Date.parse(dates.at(-1))-days*86400000).toISOString().slice(0,10);
  return clampRange(dates,start,dates.at(-1),30);
}
const zoomGroups={};
function bindBoundedTimeZoom(id,dates,minPts=30,syncIds=[],groupKey=id,onRange=null){
  const el=$("#"+id); if(!el||el.__boundedZoom)return;
  const state=zoomGroups[groupKey]||(zoomGroups[groupKey]={busy:false});
  el.on("plotly_relayout",ev=>{
    if(state.busy)return;
    let a=ev["xaxis.range[0]"],b=ev["xaxis.range[1]"];
    if(ev["xaxis.autorange"]){a=dates[0];b=dates.at(-1)}
    if(a==null||b==null)return;
    const safe=clampRange(dates,a,b,minPts);
    const targets=[id,...syncIds].filter((v,i,arr)=>arr.indexOf(v)===i);
    state.busy=true;
    Promise.all(targets.map(t=>Plotly.relayout(t,{"xaxis.range":safe,"xaxis.autorange":false})))
      .then(()=>onRange&&onRange(safe))
      .finally(()=>state.busy=false);
  });
  el.__boundedZoom=true;
}
function boundedX(dates,range=null,slider=false){
  return {...baseLayout.xaxis,
    type:"date",
    range:range||[dates[0],dates.at(-1)],
    autorange:false,
    tickformatstops:[
      {dtickrange:[null,86400000*45],value:"%b %d"},
      {dtickrange:[86400000*45,86400000*370],value:"%b %Y"},
      {dtickrange:[86400000*370,null],value:"%Y"}
    ],
    rangeslider:slider?{visible:true,thickness:.08}:undefined
  };
}
function visibleRange(dates,seriesList,range,padFrac=.06){
  const lo=nearestIndex(dates,range[0]),hi=nearestIndex(dates,range[1]);
  const vals=[];
  for(const arr of seriesList){
    for(let i=lo;i<=hi&&i<arr.length;i++){
      const v=num(arr[i]);if(Number.isFinite(v))vals.push(v);
    }
  }
  if(!vals.length)return null;
  let mn=Math.min(...vals),mx=Math.max(...vals);
  if(mn===mx){const p=Math.max(Math.abs(mn)*.03,.01);return[mn-p,mx+p]}
  const p=(mx-mn)*padFrac;
  return[mn-p,mx+p];
}
function visibleTraceRange(traces,range,padFrac=.06){
  const a=Date.parse(toISODate(range[0])),b=Date.parse(toISODate(range[1])),vals=[];
  for(const tr of traces){
    const xs=tr.x||[],ys=tr.y||[];
    for(let i=0;i<Math.min(xs.length,ys.length);i++){
      const t=Date.parse(toISODate(xs[i])),v=num(ys[i]);
      if(t>=a&&t<=b&&Number.isFinite(v))vals.push(v);
    }
  }
  if(!vals.length)return null;
  let mn=Math.min(...vals),mx=Math.max(...vals);
  if(mn===mx){const p=Math.max(Math.abs(mn)*.03,.01);return[mn-p,mx+p]}
  const p=(mx-mn)*padFrac;return[mn-p,mx+p];
}
function drawdown(nav){let peak=-Infinity;return nav.map(v=>{v=num(v);peak=Math.max(peak,v);return peak>0?(v/peak-1)*100:0})}
const renderedPanels=new Set(["history"]);
function refreshVisiblePlots(panelId){
  const panel=document.getElementById(panelId); if(!panel)return;
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    panel.querySelectorAll(".chart").forEach(el=>{
      if(el.data&&window.Plotly?.Plots?.resize){
        try{window.Plotly.Plots.resize(el)}catch(e){console.warn("Plot resize failed",el.id,e)}
      }
    });
    window.dispatchEvent(new Event("resize"));
  }));
}
function renderPanelWhenVisible(panelId){
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    if(!window.__dashboardReady)return;
    if(!renderedPanels.has(panelId)){
      if(panelId==="capital")renderCapital();
      else if(panelId==="treasury")renderTreasury();
      else if(panelId==="trades")renderTrades(document.getElementById("tradeSearch")?.value||"");
      else if(panelId==="forward")renderForward();
      else if(panelId==="rules")renderRules();
      renderedPanels.add(panelId);
    }
    refreshVisiblePlots(panelId);
  }));
}
function bindTabs(){
  const tabs=[...document.querySelectorAll(".tab")];
  const panels=[...document.querySelectorAll(".panel")];
  tabs.forEach(b=>{
    b.onclick=()=>{
      tabs.forEach(x=>x.classList.remove("active"));
      panels.forEach(x=>x.classList.remove("active"));
      b.classList.add("active");
      const panel=document.getElementById(b.dataset.tab);
      if(panel)panel.classList.add("active");
      renderPanelWhenVisible(b.dataset.tab);
    };
  });
}

let S,RISK,TBILL,MODEL,ANNUAL,MONTHLY,TRADES,FSTAT,FNAV,FTR,ACCOUNT,SPEC,EXEC,LEGACY,LEGACYDD,VERS,CAM,CMC,CAPAN,CRS,CDDA,CDDE,CCORR,CREG,CWORST,CRISIS,CAPDAILY,RCSTAT,RCSUM,RCDAILY,RCTRADES,RCSIGNALS,ORIGINAL_TRACES;
let historyRange,capitalRange=null;

function renderHistory(range){
  const dates=EXEC.map(r=>r.date),safe=clampRange(dates,range[0],range[1],30);historyRange=safe;
  $("#historyStart").value=safe[0];$("#historyEnd").value=safe[1];
  const navSame=EXEC.map(r=>num(r.same_close)),navStrict=EXEC.map(r=>num(r.strict_next_open)),navT6=EXEC.map(r=>num(r.next_open_t6));
  const traces=[
    {x:dates,y:navSame,name:"Same-Close",type:"scatter",mode:"lines",line:{width:1.9,color:COLORS.same}},
    {x:dates,y:navStrict,name:"Strict Next-Open",type:"scatter",mode:"lines",line:{width:2.6,color:COLORS.strict}},
    {x:dates,y:navT6,name:"Next-Open → T+6",type:"scatter",mode:"lines",line:{width:1.8,color:COLORS.t6}},
    {x:TBILL.map(r=>r.date),y:TBILL.map(r=>num(r.nav)),name:"Next-Open + 3M Treasury",type:"scatter",mode:"lines",line:{width:2.5,color:COLORS.tbill}},
    {x:LEGACY.map(r=>r.date),y:LEGACY.map(r=>1+num(r.legacy_risk_v1_3m)/100),name:"Same-Close + 3M Treasury · monthly evidence",type:"scatter",mode:"lines+markers",marker:{size:4},line:{width:1.7,dash:"dash",color:COLORS.legacyTbill}},
    {x:LEGACY.map(r=>r.date),y:LEGACY.map(r=>1+num(r.exposure_100)/100),name:"100% Stock Exposure · monthly evidence",type:"scatter",mode:"lines+markers",marker:{size:4},line:{width:1.6,dash:"dot",color:COLORS.full}}
  ];
  const archived=ORIGINAL_TRACES.classification==="ORIGINAL_REPORT_TRACE_ARCHIVE_NOT_NEW_BACKTEST"?ORIGINAL_TRACES.series.filter(r=>r.variant!=="RISK-SAME-CLOSE"):[];
  const archivedLabel={"RISK-FIXED3":"Fixed3 · original report points","RISK-11-14-SAME-CLOSE":"11/14 · original report points"};
  const archivedColor={"RISK-FIXED3":"#e5a44d","RISK-11-14-SAME-CLOSE":"#e879a5"};
  archived.forEach(r=>traces.push({x:r.rows.map(x=>x.date),y:r.rows.map(x=>x.nav),name:archivedLabel[r.variant],type:"scatter",mode:"markers",marker:{size:2.5,color:archivedColor[r.variant]},hovertemplate:"%{x}<br>NAV %{y:.4f}<extra></extra>"}));
  const lay={...baseLayout,xaxis:{...boundedX(dates,safe,true),title:"Market date"},yaxis:{...baseLayout.yaxis,title:"NAV multiple",fixedrange:true}};
  Plotly.react("historyChart",traces,lay,plotCfg);
  const dd=[
    {x:dates,y:drawdown(navSame),name:"Same-Close",type:"scatter",mode:"lines",line:{width:1.7,color:COLORS.same}},
    {x:dates,y:drawdown(navStrict),name:"Strict Next-Open",type:"scatter",mode:"lines",line:{width:2.2,color:COLORS.strict}},
    {x:dates,y:drawdown(navT6),name:"Next-Open → T+6",type:"scatter",mode:"lines",line:{width:1.6,color:COLORS.t6}},
    {x:TBILL.map(r=>r.date),y:TBILL.map(r=>num(r.drawdown)*100),name:"Next-Open + 3M Treasury",type:"scatter",mode:"lines",line:{width:2.1,color:COLORS.tbill}},
    {x:LEGACYDD.map(r=>r.date),y:LEGACYDD.map(r=>num(r.legacy_risk_v1_3m)),name:"Same-Close + 3M · monthly DD",type:"scatter",mode:"lines",line:{width:1.5,dash:"dash",color:COLORS.legacyTbill}},
    {x:LEGACYDD.map(r=>r.date),y:LEGACYDD.map(r=>num(r.exposure_100)),name:"100% Exposure · monthly DD",type:"scatter",mode:"lines",line:{width:1.5,dash:"dot",color:COLORS.full}}
  ];
  archived.forEach(r=>dd.push({x:r.rows.map(x=>x.date),y:r.rows.map(x=>x.drawdown*100),name:archivedLabel[r.variant],type:"scatter",mode:"markers",marker:{size:2.5,color:archivedColor[r.variant]}}));
  Plotly.react("historyDDChart",dd,{...baseLayout,xaxis:boundedX(dates,safe,false),yaxis:{...baseLayout.yaxis,title:"Drawdown %",ticksuffix:"%",fixedrange:true}},plotCfg);
  const applyVisibleY=safe=>{
    historyRange=safe;$("#historyStart").value=safe[0];$("#historyEnd").value=safe[1];
    const navY=visibleTraceRange(traces,safe,.08);
    const ddY=visibleTraceRange(dd,safe,.08);
    const jobs=[];
    if(navY)jobs.push(Plotly.relayout("historyChart",{"yaxis.range":navY,"yaxis.autorange":false}));
    if(ddY)jobs.push(Plotly.relayout("historyDDChart",{"yaxis.range":[Math.min(ddY[0],-0.1),Math.min(0.5,ddY[1]+0.2)],"yaxis.autorange":false}));
    return Promise.all(jobs);
  };
  bindBoundedTimeZoom("historyChart",dates,30,["historyDDChart"],"history",applyVisibleY);
  bindBoundedTimeZoom("historyDDChart",dates,30,["historyChart"],"history",applyVisibleY);
  applyVisibleY(safe);
  $("#historyCards").innerHTML=[
    metric("Fixed 3-slot CAGR","9.48%"),
    metric("Risk V1 10/14 CAGR","10.78%"),
    metric("Strict Next-Open CAGR",pct(S.historical.cagr_pct),"good"),
    metric("+3M Treasury CAGR",pct(S.treasury.cagr_pct),"good"),
    metric("100% Exposure MaxDD","-24.13%","bad"),
    metric("历史交易",S.historical.selected_trades)
  ].join("");
  $("#versionTable").innerHTML=table(VERS,[["版本",r=>esc(r.label)],["分类",r=>esc(r.class)],["CAGR",r=>pct(r.cagr_pct)],["MaxDD",r=>pct(r.max_dd_pct)],["Sharpe",r=>fmt(r.sharpe,2)],["曲线证据",r=>r.curve_granularity?esc(r.curve_granularity):(r.curve_available?"<span class='pill'>有</span>":"<span class='pill'>指标-only</span>")],["状态",r=>esc(r.status)]]);
}
function setHistoryWindow(range){
  const dates=EXEC.map(r=>r.date),safe=clampRange(dates,range[0],range[1],30);
  historyRange=safe;$("#historyStart").value=safe[0];$("#historyEnd").value=safe[1];
  const hEl=$("#historyChart"),dEl=$("#historyDDChart");
  const navY=visibleTraceRange(hEl?.data||[],safe,.08);
  const ddY=visibleTraceRange(dEl?.data||[],safe,.08);
  const state=zoomGroups.history||(zoomGroups.history={busy:false});
  state.busy=true;
  const jobs=[
    Plotly.relayout("historyChart",{"xaxis.range":safe,"xaxis.autorange":false}),
    Plotly.relayout("historyDDChart",{"xaxis.range":safe,"xaxis.autorange":false})
  ];
  if(navY)jobs.push(Plotly.relayout("historyChart",{"yaxis.range":navY,"yaxis.autorange":false}));
  if(ddY)jobs.push(Plotly.relayout("historyDDChart",{"yaxis.range":[Math.min(ddY[0],-0.1),Math.min(0.5,ddY[1]+0.2)],"yaxis.autorange":false}));
  return Promise.all(jobs).finally(()=>state.busy=false);
}
function bindHistory(){
  const dates=EXEC.map(r=>r.date);$("#historyStart").min=dates[0];$("#historyStart").max=dates.at(-1);$("#historyEnd").min=dates[0];$("#historyEnd").max=dates.at(-1);
  $("#historyPresets").onclick=e=>{const b=e.target.closest("button[data-range]");if(!b)return;$$("#historyPresets button").forEach(x=>x.classList.toggle("active",x===b));setHistoryWindow(presetRange(dates,b.dataset.range))};
  $("#historyApply").onclick=()=>setHistoryWindow([$("#historyStart").value,$("#historyEnd").value]);
  $("#historyReset").onclick=()=>{$$("#historyPresets button").forEach(x=>x.classList.toggle("active",x.dataset.range==="ALL"));setHistoryWindow([dates[0],dates.at(-1)])};
}

function renderTreasury(){
  const modelBy=Object.fromEntries(MODEL.map(r=>[r.version,r]));
  const strict=modelBy["Next-Open Cash 0%"],tb=modelBy["Next-Open + 3M Treasury FINAL"],same=modelBy["Same-Close Risk V1"],sameTb=modelBy["Same-Close + 3M Treasury"];
  $("#treasuryCards").innerHTML=[
    metric("Next-Open +3M Final NAV",fmt(tb.final_nav,3)+"x"),
    metric("Final NAV 增量","+"+fmt((num(tb.final_nav)-num(strict.final_nav))*100,2)+"pp","good"),
    metric("CAGR 增量","+"+fmt((num(tb.cagr)-num(strict.cagr))*100,2)+"pp","good"),
    metric("MaxDD 改善","+"+fmt((Math.abs(num(strict.mdd))-Math.abs(num(tb.mdd)))*100,2)+"pp","good"),
    metric("Same-Close CAGR 增量","+"+fmt((num(sameTb.cagr)-num(same.cagr))*100,2)+"pp"),
    metric("Cash overlay","不是独立 Alpha","neutral")
  ].join("");
  Plotly.react("treasuryDailyChart",[
    {x:RISK.map(r=>r.date),y:RISK.map(r=>num(r.mtm_nav)),name:"Next-Open Cash 0%",type:"scatter",mode:"lines",line:{width:2.2,color:COLORS.strict}},
    {x:TBILL.map(r=>r.date),y:TBILL.map(r=>num(r.nav)),name:"Next-Open + 3M Treasury",type:"scatter",mode:"lines",line:{width:2.4,color:COLORS.tbill}}
  ],{...baseLayout,xaxis:boundedX(RISK.map(r=>r.date),null,true),yaxis:{...baseLayout.yaxis,title:"NAV",fixedrange:true}},plotCfg);
  const riskMap=new Map(RISK.map(r=>[r.date,num(r.mtm_nav)]));
  const upl=TBILL.filter(r=>riskMap.has(r.date)).map(r=>({date:r.date,pp:(num(r.nav)-riskMap.get(r.date))*100,relative:(num(r.nav)/riskMap.get(r.date)-1)*100}));
  Plotly.react("treasuryUpliftChart",[
    {x:upl.map(r=>r.date),y:upl.map(r=>r.pp),name:"NAV uplift vs 0% cash",type:"scatter",mode:"lines",line:{width:2.3,color:COLORS.tbill},fill:"tozeroy"},
    {x:upl.map(r=>r.date),y:upl.map(r=>r.relative),name:"Relative uplift %",type:"scatter",mode:"lines",line:{width:1.5,dash:"dash",color:COLORS.gold},yaxis:"y2"}
  ],{...baseLayout,xaxis:boundedX(upl.map(r=>r.date)),yaxis:{...baseLayout.yaxis,title:"Initial-capital pp",fixedrange:true},yaxis2:{title:"Relative uplift %",overlaying:"y",side:"right",showgrid:false,ticksuffix:"%",fixedrange:true}},plotCfg);
  Plotly.react("treasuryLegacyChart",[
    {x:LEGACY.map(r=>r.date),y:LEGACY.map(r=>1+num(r.legacy_risk_v1)/100),name:"Same-Close Risk V1",type:"scatter",mode:"lines+markers",marker:{size:4},line:{width:2,color:COLORS.same}},
    {x:LEGACY.map(r=>r.date),y:LEGACY.map(r=>1+num(r.legacy_risk_v1_3m)/100),name:"Same-Close + 3M Treasury",type:"scatter",mode:"lines+markers",marker:{size:4},line:{width:2.3,color:COLORS.legacyTbill}}
  ],{...baseLayout,xaxis:boundedX(LEGACY.map(r=>r.date)),yaxis:{...baseLayout.yaxis,title:"Monthly-evidence NAV",fixedrange:true}},plotCfg);
  bindBoundedTimeZoom("treasuryDailyChart",RISK.map(r=>r.date),30);
  bindBoundedTimeZoom("treasuryUpliftChart",upl.map(r=>r.date),30);
  bindBoundedTimeZoom("treasuryLegacyChart",LEGACY.map(r=>r.date),6);
  const ann0=ANNUAL.map(r=>num(r["Next-Open Cash 0%"])*100),annT=ANNUAL.map(r=>num(r["Next-Open + 3M美债"])*100);
  Plotly.react("treasuryAnnualChart",[
    {x:ANNUAL.map(r=>r.year),y:ann0,name:"0% Cash",type:"bar",marker:{color:COLORS.strict}},
    {x:ANNUAL.map(r=>r.year),y:annT,name:"+3M Treasury",type:"bar",marker:{color:COLORS.tbill}},
    {x:ANNUAL.map(r=>r.year),y:annT.map((v,i)=>v-ann0[i]),name:"Treasury uplift pp",type:"scatter",mode:"lines+markers",line:{color:COLORS.gold,width:2},yaxis:"y2"}
  ],{...baseLayout,barmode:"group",yaxis:{...baseLayout.yaxis,title:"Annual return %"},yaxis2:{title:"Uplift pp",overlaying:"y",side:"right",showgrid:false}},plotCfg);
  $("#modelTable").innerHTML=table(MODEL,[["版本",r=>esc(r.version)],["Final NAV",r=>fmt(r.final_nav,3)+"x"],["累计收益",r=>pct(num(r.cum)*100)],["CAGR",r=>pct(num(r.cagr)*100)],["MaxDD",r=>pct(num(r.mdd)*100)],["Sharpe",r=>fmt(r.sharpe,3)],["Calmar",r=>fmt(r.calmar,3)]]);
  $("#crisisTable").innerHTML=table(CRISIS,[["窗口",r=>esc(r.window)],["系列",r=>esc(r.series)],["窗口收益",r=>pct(num(r.return)*100)]]);
}

function setCapitalWindow(range){
  const dates=CAPDAILY.map(r=>r.date),safe=clampRange(dates,range[0],range[1],30);
  capitalRange=safe;
  $("#capitalStart").value=safe[0];$("#capitalEnd").value=safe[1];
  const el=$("#capitalNavChart");
  const yR=visibleTraceRange(el?.data||[],safe,.06);
  const state=zoomGroups["capital-nav"]||(zoomGroups["capital-nav"]={busy:false});
  state.busy=true;
  const jobs=[Plotly.relayout("capitalNavChart",{"xaxis.range":safe,"xaxis.autorange":false})];
  if(yR)jobs.push(Plotly.relayout("capitalNavChart",{"yaxis.range":yR,"yaxis.autorange":false}));
  return Promise.all(jobs).finally(()=>state.busy=false);
}
function bindCapital(){
  const dates=CAPDAILY.map(r=>r.date);
  $("#capitalStart").min=dates[0];$("#capitalStart").max=dates.at(-1);
  $("#capitalEnd").min=dates[0];$("#capitalEnd").max=dates.at(-1);
  if(!$("#capitalPresets").__bound){
    $("#capitalPresets").onclick=e=>{
      const b=e.target.closest("button[data-range]");if(!b)return;
      $$("#capitalPresets button").forEach(x=>x.classList.toggle("active",x===b));
      setCapitalWindow(presetRange(dates,b.dataset.range));
    };
    $("#capitalApply").onclick=()=>setCapitalWindow([$("#capitalStart").value,$("#capitalEnd").value]);
    $("#capitalReset").onclick=()=>{
      $$("#capitalPresets button").forEach(x=>x.classList.toggle("active",x.dataset.range==="ALL"));
      setCapitalWindow([dates[0],dates.at(-1)]);
    };
    $("#capitalPresets").__bound=true;
  }
}
function renderCapital(){
  const core=CMC.find(r=>num(r.sleeve)===0),sel=CMC.find(r=>Math.abs(num(r.sleeve)-.2)<1e-9);
  $("#capitalCards").innerHTML=[
    metric("Core only",fmt(core.ending,3)+"x"),
    metric("Core +20% Risk",fmt(CAM.ending_multiple,3)+"x","good"),
    metric("CAGR",pct(CAM.cagr_pct),"good"),
    metric("MaxDD",pct(CAM.max_dd_pct)),
    metric("平均股票暴露",pct(CAM.avg_exposure_pct)),
    metric("Risk+互动增长占比",pct(CAM.riskv1_incremental_log_growth_share_pct))
  ].join("");

  const capDates=CAPDAILY.map(r=>r.date);
  const safe=capitalRange||[capDates[0],capDates.at(-1)];
  const capTraces=[
    {x:capDates,y:CAPDAILY.map(r=>num(r.capital_layer_v1)),name:"Capital Layer V1 · real daily account replay",type:"scatter",mode:"lines",line:{width:2.8,color:COLORS.gold}},
    {x:capDates,y:CAPDAILY.map(r=>num(r.core_only_equity)),name:"Core only · same daily account clock",type:"scatter",mode:"lines",line:{width:1.8,color:COLORS.same}}
  ];
  const yR=visibleTraceRange(capTraces,safe,.06);
  Plotly.react("capitalNavChart",capTraces,{
    ...baseLayout,
    xaxis:{...boundedX(capDates,safe,true),title:"Market date"},
    yaxis:{...baseLayout.yaxis,title:"Account NAV multiple",fixedrange:true,...(yR?{range:yR,autorange:false}:{})}
  },plotCfg);
  bindBoundedTimeZoom("capitalNavChart",capDates,30,[],"capital-nav",r=>{
    capitalRange=r;$("#capitalStart").value=r[0];$("#capitalEnd").value=r[1];
    const yy=visibleTraceRange($("#capitalNavChart")?.data||[],r,.06);
    return yy?Plotly.relayout("capitalNavChart",{"yaxis.range":yy,"yaxis.autorange":false}):null;
  });
  bindCapital();
  $("#capitalStart").value=safe[0];$("#capitalEnd").value=safe[1];

  const x=CMC.map(r=>num(r.sleeve)*100);
  Plotly.react("capitalMarginalChart",[
    {x,y:CMC.map(r=>num(r.cagr_pct)),name:"CAGR %",type:"scatter",mode:"lines+markers",line:{width:2.4,color:COLORS.strict}},
    {x,y:CMC.map(r=>num(r.avg_exposure_pct)),name:"Avg exposure %",type:"bar",marker:{color:COLORS.tbill},opacity:.55,yaxis:"y2"},
    {x:[20],y:[num(sel.cagr_pct)],name:"Frozen 20%",type:"scatter",mode:"markers",marker:{size:13,color:COLORS.gold,symbol:"diamond"}}
  ],{...baseLayout,xaxis:{...baseLayout.xaxis,title:"Risk V1 sleeve %"},yaxis:{...baseLayout.yaxis,title:"CAGR %"},yaxis2:{title:"Avg exposure %",overlaying:"y",side:"right",showgrid:false}},plotCfg);
  Plotly.react("capitalAnnualChart",[
    {x:CAPAN.map(r=>r.year),y:CAPAN.map(r=>num(r.return_pct)),name:"Return %",type:"bar",marker:{color:COLORS.strict}},
    {x:CAPAN.map(r=>r.year),y:CAPAN.map(r=>num(r.avg_exposure_pct)),name:"Avg exposure %",type:"scatter",mode:"lines+markers",line:{width:2,color:COLORS.tbill},yaxis:"y2"}
  ],{...baseLayout,yaxis:{...baseLayout.yaxis,title:"Annual return %"},yaxis2:{title:"Exposure %",overlaying:"y",side:"right",showgrid:false}},plotCfg);
  Plotly.react("capitalSourceChart",[{x:CRS.map(r=>num(r.share_of_total_log_growth_pct)),y:CRS.map(r=>r.source),type:"bar",orientation:"h",marker:{color:[COLORS.strict,COLORS.tbill]},text:CRS.map(r=>pct(r.share_of_total_log_growth_pct)),textposition:"auto",name:"Log growth share"}],{...baseLayout,showlegend:false,xaxis:{...baseLayout.xaxis,title:"Share of total log growth %"}},plotCfg);
  Plotly.react("capitalCorrChart",[
    {x:CCORR.map(r=>r.window_days),y:CCORR.map(r=>num(r.median_corr)),name:"Median corr",type:"scatter",mode:"lines+markers",line:{width:2.4,color:COLORS.strict}},
    {x:CCORR.map(r=>r.window_days),y:CCORR.map(r=>num(r.p10_corr)),name:"P10",type:"scatter",mode:"lines+markers",line:{width:1.5,dash:"dash",color:COLORS.tbill}},
    {x:CCORR.map(r=>r.window_days),y:CCORR.map(r=>num(r.p90_corr)),name:"P90",type:"scatter",mode:"lines+markers",line:{width:1.5,dash:"dash",color:COLORS.gold}}
  ],{...baseLayout,xaxis:{...baseLayout.xaxis,title:"Rolling window days"},yaxis:{...baseLayout.yaxis,title:"Correlation",range:[-0.15,.35]}},plotCfg);
  $("#capitalDDTable").innerHTML=table(CDDA,[["Peak",r=>r.peak_date],["Trough",r=>r.trough_date],["Capital Layer DD",r=>pct(r.capital_layer_drawdown_pct)],["Core same-window",r=>pct(r.core_only_same_window_return_pct)],["Risk incremental",r=>pct(r.riskv1_incremental_effect_pp)],["Recovered",r=>r.recovery_date]]);
  $("#capitalRegimeTable").innerHTML=table(CREG,[["市场状态",r=>esc(r.market_state)],["月份",r=>r.months],["月均收益",r=>pct(num(r.strategy_mean_monthly)*100)],["月胜率",r=>pct(r.strategy_win_month_pct)],["SP月均",r=>pct(num(r.sp_mean_monthly)*100)],["年化均值",r=>pct(r.strategy_annualized_mean_pct)]]);
  $("#capitalWorstTable").innerHTML=table(CWORST.slice(0,12),[["日期",r=>r.date],["账户收益",r=>pct(r.ret_pct)],["前日暴露",r=>pct(num(r.pre_day_exposure)*100)],["前日Core",r=>pct(num(r.pre_day_core_exposure)*100)],["前日Risk",r=>pct(num(r.pre_day_rv_exposure)*100)],["当日DD",r=>pct(r.dd_pct)]]);
}

function renderTrades(filter=""){
  const q=filter.trim().toLowerCase(),rows=TRADES.filter(r=>!q||[r.symbol,r.slot,r.signal_date,r.entry_date,r.exit_date].join(" ").toLowerCase().includes(q));
  const wins=TRADES.filter(r=>num(r.net_return)>0).length,avg=TRADES.reduce((s,r)=>s+(num(r.net_return)||0),0)/TRADES.length;
  $("#tradeCards").innerHTML=[
    metric("交易数",TRADES.length),metric("胜率",pct(wins/TRADES.length*100)),metric("平均单笔",pct(avg*100)),
    metric("股票数",new Set(TRADES.map(r=>r.symbol)).size),metric("首个信号",TRADES[0]?.signal_date||"—"),metric("最后信号",TRADES.at(-1)?.signal_date||"—")
  ].join("");
  Plotly.react("tradeHist",[{x:TRADES.map(r=>num(r.net_return)*100),type:"histogram",nbinsx:40,name:"Net return",marker:{color:COLORS.strict}}],{...baseLayout,showlegend:false,xaxis:{...baseLayout.xaxis,title:"Trade net return %"},yaxis:{...baseLayout.yaxis,title:"Count"}},plotCfg);
  // Annual trade count must follow actual executions (entry_date), not signal_date.
  // This matters for next-open trades that cross a year boundary.
  const yr={};TRADES.forEach(r=>{const y=(r.entry_date||r.signal_date||"").slice(0,4);if(y)yr[y]=(yr[y]||0)+1});
  const years=Object.keys(yr).sort(),yearCounts=years.map(y=>yr[y]);
  Plotly.react("tradeYearChart",[{
    x:years,
    y:yearCounts,
    type:"bar",
    name:"Executed trades",
    opacity:1,
    marker:{
      color:COLORS.tbill,
      opacity:1,
      line:{color:"#d9e7f8",width:1.2}
    },
    text:yearCounts.map(String),
    textposition:"outside",
    textfont:{color:"#edf4ff",size:12},
    cliponaxis:false,
    hovertemplate:"%{x}: %{y} executed trades<extra></extra>"
  }],{
    ...baseLayout,
    showlegend:false,
    bargap:.24,
    xaxis:{...baseLayout.xaxis,type:"category",categoryorder:"array",categoryarray:years,title:"Entry year"},
    yaxis:{...baseLayout.yaxis,title:"Executed trades",rangemode:"tozero",dtick:10,gridcolor:"#182235"},
    margin:{...baseLayout.margin,t:38}
  },plotCfg);
  $("#tradeCount").textContent=rows.length+" / "+TRADES.length;
  $("#tradeTable").innerHTML=table(rows,[["Symbol",r=>esc(r.symbol)],["Slot",r=>r.slot],["Signal",r=>r.signal_date],["Entry",r=>r.entry_date],["Entry Open",r=>fmt(r.entry_open,2)],["Exit",r=>r.exit_date],["Exit Close",r=>fmt(r.exit_close,2)],["Net Return",r=>pct(num(r.net_return)*100)],["Rank",r=>fmt(r.rank_score,3)],["Vol20",r=>pct(num(r.vol20)*100)]]);
}

function renderRecoveredCoreForward(){
  const accountLabel={
    CORE_ONLY:"Core Only",
    CORE_PLUS_RISK_T5:"Core + Risk T5",
    CORE_PLUS_RISK_T6:"Core + Risk T6"
  };
  const accountColor={
    CORE_ONLY:COLORS.gold,
    CORE_PLUS_RISK_T5:COLORS.tbill,
    CORE_PLUS_RISK_T6:COLORS.t6
  };
  const validation=RCSTAT.pre_forward_validation_pass?"PASS":"CHECK";
  $("#recoveredCoreCards").innerHTML=[
    metric("状态",RCSTAT.state||"—"),
    metric("Pre-Forward 验证",validation,validation==="PASS"?"good":"warn"),
    metric("Freeze",RCSTAT.freeze_date||"—"),
    metric("Market as-of",RCSTAT.market_last||"PENDING"),
    metric("正式 Signals",RCSTAT.prospective_signal_rows??0),
    metric("NAV 行",RCSTAT.prospective_nav_rows??0)
  ].join("");

  if(RCDAILY.length){
    $("#recoveredCoreEmpty").style.display="none";
    const groups={};
    RCDAILY.forEach(r=>(groups[r.account]??=[]).push(r));
    const traces=Object.entries(groups).map(([account,rows])=>({
      x:rows.map(r=>r.date),
      y:rows.map(r=>num(r.nav)),
      name:accountLabel[account]||account,
      type:"scatter",mode:"lines+markers",
      line:{width:account==="CORE_ONLY"?2.2:2.6,color:accountColor[account]||COLORS.muted}
    }));
    const dates=[...new Set(RCDAILY.map(r=>r.date))].sort();
    Plotly.react("recoveredCoreChart",traces,{
      ...baseLayout,
      xaxis:boundedX(dates,null,true),
      yaxis:{...baseLayout.yaxis,title:"Prospective NAV",fixedrange:true}
    },plotCfg);
    bindBoundedTimeZoom("recoveredCoreChart",dates,Math.min(10,dates.length));
  }else{
    Plotly.purge("recoveredCoreChart");
    $("#recoveredCoreEmpty").style.display="block";
    $("#recoveredCoreEmpty").innerHTML="<b>等待首个正式 Recovered Core Forward 样本</b><br>规则与三账户执行链已经验证通过；只有 signal_date &gt; 2026-11-02 的真实样本才会进入这里。";
  }

  $("#recoveredCoreSummaryTable").innerHTML=RCSUM.length?table(RCSUM,[
    ["账户",r=>esc(accountLabel[r.account]||r.account)],
    ["NAV",r=>fmt(r.ending_nav,4)],
    ["累计收益",r=>pct(r.return_pct)],
    ["MaxDD",r=>pct(r.maxdd_pct)],
    ["平均总暴露",r=>pct(r.avg_total_exposure_pct)],
    ["Core暴露",r=>pct(r.avg_core_exposure_pct)],
    ["Risk暴露",r=>pct(r.avg_risk_exposure_pct)],
    ["Core平仓",r=>r.core_closed||0],
    ["Risk平仓",r=>r.risk_closed||0],
    ["Open",r=>r.open_positions||0]
  ]):"<div class='empty' style='display:block'>尚未产生正式三账户 NAV。</div>";

  const tradeRows=[...RCTRADES].sort((a,b)=>String(b.entry_date||b.signal_date||"").localeCompare(String(a.entry_date||a.signal_date||"")));
  $("#recoveredCoreTradeTable").innerHTML=tradeRows.length?table(tradeRows.slice(0,100),[
    ["账户",r=>esc(accountLabel[r.account]||r.account)],
    ["类型",r=>esc(r.kind||"—")],
    ["Symbol",r=>esc(r.symbol||"—")],
    ["Signal",r=>esc(r.signal_date||"—")],
    ["Entry",r=>esc(r.entry_date||"—")],
    ["Exit",r=>esc(r.exit_date||"—")],
    ["Net",r=>Number.isFinite(num(r.net_return))?pct(num(r.net_return)*100):"—"],
    ["状态",r=>esc(r.status||"—")]
  ]):"<div class='empty' style='display:block'>暂无正式持仓或完成交易。</div>";

  $("#recoveredCoreSignalTable").innerHTML=RCSIGNALS.length?table(RCSIGNALS.slice().reverse().slice(0,100),[
    ["机制",r=>esc(r.mechanism||"—")],
    ["Symbol",r=>esc(r.symbol||"—")],
    ["Signal",r=>esc(r.signal_date||"—")],
    ["Entry",r=>esc(r.entry_date||"—")],
    ["Position",r=>fmt(r.position,3)],
    ["Occupancy",r=>fmt(r.occupancy,3)],
    ["StopATR",r=>fmt(r.stop_atr,3)],
    ["Rank",r=>esc(r.rank||"—")]
  ]):"<div class='empty' style='display:block'>暂无 post-freeze 正式信号。</div>";

  $("#recoveredCoreNote").innerHTML=
    "<b>治理：</b> Recovered Core V1 是独立 prospective lineage；NAV 从 1.0 开始，禁止历史回填。"+
    "<br><b>三账户：</b> Core Only / Core + Risk T5 / Core + Risk T6；Core-first cash、无杠杆。"+
    "<br><b>旧 Capital Layer：</b> 5.2803x 仅作为历史研究参考，不与本 Forward 曲线拼接。"+
    "<br><b>同步：</b> "+esc(RCSTAT.risk_core_sync_pass===true?"Core/Risk 同日 PASS":(RCSTAT.market_last?"等待同日门槛":"等待首个 eligible session"));
}


async function renderRecoveredCoreRetrospective(){
  if($("#recoveredCoreRetrospective"))return;
  $("#recoveredCoreNote").insertAdjacentHTML("afterend",'<div class="card section" id="recoveredCoreRetrospective"><h2>Recovered Core V1 · 历史补跑（三账户）</h2><div id="coreReplayNote" class="note">读取中…</div><div id="coreReplayChart" class="chart"></div><div id="coreReplayTable" class="tablewrap"></div><div id="coreReplayGate" class="tablewrap"></div></div>');
  try{
    const d=await json("data/recovered_core_retrospective_20261204.json");
    if(d.classification!=="NOT_OFFICIAL_FORWARD_NOT_LEGACY_CAPITAL_LAYER")throw Error("研究分类不符");
    const labels={CORE_ONLY:"Core Only",CORE_PLUS_RISK_T5:"Core + Risk T5",CORE_PLUS_RISK_T6:"Core + Risk T6"};
    const colors={CORE_ONLY:COLORS.gold,CORE_PLUS_RISK_T5:COLORS.tbill,CORE_PLUS_RISK_T6:COLORS.t6};
    $("#coreReplayNote").textContent=d.boundary+" 冻结后 → "+d.market_last+"；仅独立历史补跑；不是正式 Forward，也不继承旧 Capital Layer 净值。Core Occupancy 为恢复代理定义。";
    const dates=[...new Set(d.daily.map(r=>r.date))].sort();
    Plotly.react("coreReplayChart",Object.keys(labels).map(k=>{const rows=d.daily.filter(r=>r.account===k);return{x:rows.map(r=>r.date),y:rows.map(r=>r.nav),name:labels[k],type:"scatter",mode:"lines+markers",line:{width:2,color:colors[k]}}}),{...baseLayout,xaxis:boundedX(dates,null,true),yaxis:{...baseLayout.yaxis,title:"Research NAV",fixedrange:true}},plotCfg);
    $("#coreReplayTable").innerHTML=table(d.summary,[["账户",r=>esc(labels[r.account])],["NAV",r=>fmt(r.ending_nav,4)],["收益",r=>pct(r.return_pct)],["MaxDD",r=>pct(r.maxdd_pct)],["平均暴露",r=>pct(r.avg_total_exposure_pct)],["Core 平仓",r=>r.core_closed],["Risk 平仓",r=>r.risk_closed],["持仓",r=>r.open_positions]]);
    $("#coreReplayGate").innerHTML='<h3>Wall A 入场漏斗</h3><p>已接受信号 '+d.signals+'；次日开盘拒绝 '+d.rejected_a.length+'；等待开盘 '+d.pending_a.length+'。</p>'+table(d.rejected_a,[["股票",r=>esc(r.symbol)],["信号日期",r=>esc(r.signal_date)],["宽度/入场价",r=>pct(num(r.width_entry)*100)],["StopATR",r=>fmt(r.stopatr,3)],["拒绝条件",r=>esc(r.reasons.join(" / "))]])+'<p>待开盘确认（截至数据日）：'+esc(d.pending_a.map(r=>r.symbol+" "+r.signal_date).join("，"))+'</p>';
  }catch(e){$("#coreReplayNote").textContent="研究数据读取失败："+String(e.message||e);}
}

function renderForward(){
  $("#forwardCards").innerHTML=[
    metric("状态",FSTAT.state),metric("验证",FSTAT.validation?.status||"—",FSTAT.validation?.status==="PASS"?"good":"warn"),
    metric("正式 NAV 行",FSTAT.official_nav_rows),metric("正式交易",FSTAT.official_trade_rows),
    metric("Engine recovered",FSTAT.engine_recovered_on),metric("Freeze",FSTAT.original_strategy_freeze_date)
  ].join("");
  if(FNAV.length){
    $("#forwardEmpty").style.display="none";
    Plotly.react("forwardChart",[{x:FNAV.map(r=>r.date),y:FNAV.map(r=>num(r.nav)),name:"Risk V1 Forward",type:"scatter",mode:"lines+markers",line:{width:2.5,color:COLORS.strict}}],{...baseLayout,xaxis:boundedX(FNAV.map(r=>r.date),null,true),yaxis:{...baseLayout.yaxis,title:"Forward NAV",fixedrange:true}},plotCfg);
    bindBoundedTimeZoom("forwardChart",FNAV.map(r=>r.date),Math.min(10,FNAV.length));
  }else{
    Plotly.purge("forwardChart");$("#forwardEmpty").style.display="block";$("#forwardEmpty").innerHTML="<b>暂无正式 Forward NAV</b><br>冻结引擎与历史契约已验证通过；目前仍没有 post-recovery 的正式扫描行。";
  }
  $("#slotTable").innerHTML=table(ACCOUNT.slots,[["Slot",r=>r.slot],["状态",r=>esc(r.status)],["Symbol",r=>esc(r.symbol||"—")],["Cash",r=>pct(num(r.cash)*100)],["Entry date",r=>esc(r.entry_date||"—")],["Entry price",r=>fmt(r.entry_price,2)]]);
  $("#forwardTradeTable").innerHTML=FTR.length?table(FTR,[["Symbol",r=>esc(r.symbol)],["Slot",r=>r.slot],["Signal",r=>r.signal_date],["Entry",r=>r.entry_date],["Exit",r=>r.exit_date],["Net Return",r=>pct(num(r.net_return)*100)],["Status",r=>esc(r.status)]]):"<div class='empty' style='display:block'>暂无正式 Forward 交易。</div>";
  $("#forwardNote").innerHTML="<b>Forward 规则：</b> "+esc(FSTAT.first_official_forward_rule)+"<br><br><b>当前阻塞：</b> "+(FSTAT.remaining_blockers||[]).map(esc).join(" · ");
  const blocked=(FSTAT.remaining_blockers||[]).includes("MARKET_DATA_CREDENTIALS_NOT_CONFIRMED_IN_RISK_V1_LAB");
  const receipt=FSTAT.credential_check_receipt;
  if(blocked){
    $("#forwardNote").insertAdjacentHTML("beforeend","<br><br><b>运行诊断：</b> 行情凭证尚未确认，正式扫描被安全阻断。Actions 显示 success 不等于策略已运行；0 条 NAV 不等于当日无交易。");
    if(receipt){
      $("#forwardNote").insertAdjacentHTML("beforeend","<br><b>最近已核实的检查：</b> "+esc(receipt.checked_at_utc)+" UTC · "+esc(receipt.engine_execution)+" · Longbridge "+(receipt.longbridge_ready?"READY":"NOT READY")+" · Massive "+(receipt.massive_ready?"READY":"NOT READY")+" · MarketParquet "+(receipt.marketparquet_ready?"READY":"NOT READY"));
    }
    $("#forwardNote").insertAdjacentHTML("beforeend","<br><b>恢复顺序：</b> 旧 Longbridge 账本保留为待启用；Massive 新账户独立记录，见下方。不得用历史数据冒充正式 Forward。");
  }
  renderRecoveredCoreForward();
  renderRecoveredCoreRetrospective();
  renderBoxV5Archive();
  renderMassiveProspective();
}

async function renderMassiveProspective(){
  if($("#massiveProspective"))return;
  $("#forwardNote").insertAdjacentHTML("afterend",'<div class="card section" id="massiveProspective"><h2>Risk V1 · Massive 纸面前向（新独立账户）</h2><div class="tiny">T+5 主线 / T+6 执行对照 · 自 2026-12-08 起真实盘后扫描；不承接历史回填或旧 Longbridge 账户，不代表券商成交。</div><div id="massiveProspectiveStatus" class="note">读取中…</div><div id="massiveProspectiveMetrics" class="tablewrap"></div><div id="massiveProspectiveChart" class="chart" style="display:none"></div><div id="massiveProspectivePositions" class="tablewrap"></div><div id="massiveProspectiveTrades" class="tablewrap"></div></div>');
  try {
    const d=await json("data/massive_prospective_forward.json");
    if(d.classification!=="MASSIVE_PROVIDER_PROSPECTIVE_PAPER_V1"||d.schema!=="RISK_V1_MASSIVE_DASHBOARD_V1")throw Error("数据分类不匹配");
    const variants=["RISK-NEXT-OPEN","RISK-T6"],labels={"RISK-NEXT-OPEN":"Strict T+5","RISK-T6":"T+6"};
    const dates=[...new Set(d.daily.map(r=>r.date))];
    if(dates.length!==d.session_count||d.daily.length!==2*d.session_count||d.daily.some(r=>r.date<d.first_eligible_session||!variants.includes(r.variant)||!Number.isFinite(r.nav)||r.nav<=0))throw Error("净值日期、行数或数值校验失败");
    $("#massiveProspectiveStatus").textContent=(d.session_count?"最近已同步市场日 "+d.last_market_date+" · "+d.session_count+" 个真实盘后观测":"39 日净值一致性预检通过；尚无真实前向观测。")+"；"+(d.sync_note||"");
    if(!d.session_count){$("#massiveProspectiveMetrics").innerHTML="<p>暂无前向净值、持仓或交易记录。初始账户净值 1 不视作实际扫描。</p>";return;}
    const traces=variants.map((v,i)=>{const rows=d.daily.filter(r=>r.variant===v);return {x:rows.map(r=>r.date),y:rows.map(r=>r.nav),name:labels[v],type:"scatter",mode:"lines+markers",line:{width:2.5,color:i?"#a78bfa":COLORS.strict}}});
    $("#massiveProspectiveChart").style.display="block";
    Plotly.react("massiveProspectiveChart",traces,{...baseLayout,xaxis:boundedX(dates,null,true),yaxis:{...baseLayout.yaxis,title:"前向纸面 NAV",fixedrange:true}},plotCfg);
    const latest=d.daily.filter(r=>r.date===d.last_market_date);
    $("#massiveProspectiveMetrics").innerHTML=table(latest,[["版本",r=>labels[r.variant]],["NAV",r=>fmt(r.nav,4)],["累计收益",r=>pct((r.nav-1)*100)],["当前回撤",r=>pct(r.drawdown*100)],["资金暴露",r=>pct(r.exposure*100)],["持仓",r=>r.active_slots],["待入场",r=>r.planned_slots],["累计平仓",r=>r.closed_trades]]);
    $("#massiveProspectivePositions").innerHTML="<h3>当前持仓与计划</h3>"+(d.positions.length?table(d.positions,[["版本",r=>labels[r.variant]],["股票",r=>esc(r.symbol)],["槽位",r=>r.slot],["状态",r=>esc(r.status)],["信号",r=>esc(r.signal_date)],["入场",r=>esc(r.entry_date)],["退出",r=>esc(r.exit_date)],["入场价",r=>fmt(r.entry_price,2)]]):"<p>无持仓或待入场计划。</p>");
    $("#massiveProspectiveTrades").innerHTML="<h3>已平仓交易</h3>"+(d.closed_trades.length?table(d.closed_trades.slice().reverse(),[["版本",r=>labels[r.variant]],["股票",r=>esc(r.symbol)],["入场",r=>esc(r.entry_date)],["退出",r=>esc(r.exit_date)],["净收益",r=>pct(r.net_return*100)]]):"<p>暂无平仓交易。</p>");
  }catch(e){$("#massiveProspectiveStatus").textContent="Massive 前向数据暂不可用："+String(e.message||e);}
}

async function renderBoxV5Archive(){
  if($("#boxV5Archive"))return;
  $("#forwardNote").insertAdjacentHTML("afterend",'<div class="card section" id="boxV5Archive"><h2>Risk V5 · BOX 历史执行研究</h2><div class="tiny">独立研究证据，不计入 Risk Lab 正式 Forward；不是实时交易信号。</div><div id="boxV5ArchiveStatus" class="note">读取中…</div><div id="boxV5ArchiveChart" class="chart"></div><div id="boxV5ArchiveMetrics" class="tablewrap"></div></div>');
  try {
    const d=await json("data/box_v5_archived_research.json");
    if(d.classification!=="BOX_ARCHIVED_EXECUTION_RESEARCH_NOT_STANDALONE_OFFICIAL_FORWARD"||!d.gate.overall)throw Error("研究证据分类或门槛不符");
    $("#boxV5ArchiveStatus").textContent=d.first_date+" → "+d.market_last+"；边界及 RV20 门槛通过，完整历史重合诊断未通过。仅为 BOX 存档研究；不可并入正式 Forward。";
    const variants=["RISK-NEXT-OPEN","RISK-T6"];
    const cash=d.cash_overlay;
    const cashValid=cash?.classification==="RETROSPECTIVE_RESEARCH_NOT_OFFICIAL_FORWARD"&&cash.daily.length===d.daily.length;
    const traces=variants.map((v,i)=>{
      const rows=d.daily.filter(r=>r.variant===v);
      return {x:rows.map(r=>r.date),y:rows.map(r=>r.nav),name:i?"T+6":"Strict T+5",type:"scatter",mode:"lines+markers",line:{width:2,color:i?"#a78bfa":COLORS.strict}};
    });
    if(cashValid) variants.forEach((v,i)=>{const rows=cash.daily.filter(r=>r.variant===v);traces.push({x:rows.map(r=>r.date),y:rows.map(r=>r.nav),name:(i?"T+6":"Strict T+5")+" + 3M",type:"scatter",mode:"lines",line:{width:2,dash:"dot",color:i?"#a78bfa":COLORS.strict}});});
    const legacy=d.legacy_variants;
    const legacyValid=legacy?.classification==="RETROSPECTIVE_RESEARCH_ONLY_NOT_OFFICIAL_FORWARD"&&legacy.daily.length===78;
    if(legacyValid){
      [["RISK-FIXED3","Fixed3","#e5a44d"],["RISK-SAME-CLOSE","Same-Close","#6bc2ca"]].forEach(([v,name,color])=>{const rows=legacy.daily.filter(r=>r.variant===v);traces.push({x:rows.map(r=>r.date),y:rows.map(r=>r.nav),name,type:"scatter",mode:"lines",line:{width:2,color}});});
      const rows=legacy.cash.daily;traces.push({x:rows.map(r=>r.date),y:rows.map(r=>r.nav),name:"Same-Close + 3M",type:"scatter",mode:"lines",line:{width:2,dash:"dot",color:"#6bc2ca"}});
    }
    const cons=d.conservative;
    const consValid=cons?.classification==="RETROSPECTIVE_RESEARCH_ONLY_NOT_OFFICIAL_FORWARD"&&cons.daily.length===39;
    if(consValid)traces.push({x:cons.daily.map(r=>r.date),y:cons.daily.map(r=>r.nav),name:"11/14 Conservative",type:"scatter",mode:"lines",line:{width:2,color:"#e879a5"}});
    Plotly.react("boxV5ArchiveChart",traces,{...baseLayout,xaxis:boundedX(d.daily.map(r=>r.date).filter((v,i,a)=>a.indexOf(v)===i),null,true),yaxis:{...baseLayout.yaxis,title:"研究 NAV",fixedrange:true}},plotCfg);
    $("#boxV5ArchiveMetrics").innerHTML=table(d.cost,[["版本",r=>esc(r.variant)],["成本 bps",r=>r.cost_bps],["NAV",r=>fmt(r.nav,4)],["收益",r=>pct(r.return_pct)],["MaxDD",r=>pct(r.maxdd_pct)],["平均暴露",r=>pct(r.avg_exposure_pct)],["平仓",r=>r.closed]]);
    if(cashValid) {$("#boxV5ArchiveMetrics").insertAdjacentHTML("beforeend", '<h3>3M 闲置资金研究层</h3><div class="tiny">年度固定模拟计息率 '+fmt(cash.annual_rate*100,5)+'%；不是实际美债投资收益，不计入正式 Forward。</div>'+table(cash.summary,[["版本",r=>esc(r.variant)+" + 3M"],["NAV",r=>fmt(r.nav,4)],["收益",r=>pct(r.return_pct)],["MaxDD",r=>pct(r.maxdd_pct)],["收益增量(pp)",r=>fmt(r.increment_pct,3)]]));}
    if(legacyValid) $("#boxV5ArchiveMetrics").insertAdjacentHTML("beforeend",'<h3>历史执行对照：Fixed3 / Same-Close</h3><p class="tiny">Fixed3 边界匹配 11/12；Same-Close 假设信号收盘价成交，不是可执行 Forward。3M 为按恢复计息规则的模拟收益。</p>'+table(legacy.cost,[["版本",r=>esc(r.variant)],["成本 bps",r=>r.cost_bps],["NAV",r=>fmt(r.nav,4)],["收益",r=>pct(r.return_pct)],["MaxDD",r=>pct(r.maxdd_pct)],["平均暴露",r=>pct(r.avg_exposure_pct)],["平仓",r=>r.closed]])+table([legacy.cash.summary],[["版本",r=>esc(r.variant)+" + 3M"],["NAV",r=>fmt(r.nav,4)],["收益",r=>pct(r.return_pct)],["MaxDD",r=>pct(r.maxdd_pct)],["收益增量(pp)",r=>fmt(r.increment_pct,3)]]));
    if(consValid) $("#boxV5ArchiveMetrics").insertAdjacentHTML("beforeend",'<h3>11/14 保守风控</h3><p class="tiny">原报告阈值恢复，历史逐笔身份未获独立验证；收盘成交假设。历史 CAGR 10.59%，MaxDD -9.02%。</p>'+table(cons.cost,[["版本",r=>esc(r.variant)],["成本 bps",r=>r.cost_bps],["NAV",r=>fmt(r.nav,4)],["收益",r=>pct(r.return_pct)],["MaxDD",r=>pct(r.maxdd_pct)],["平均暴露",r=>pct(r.avg_exposure_pct)],["平仓",r=>r.closed]]));
  } catch(e){
    $("#boxV5ArchiveStatus").textContent="研究快照暂不可用："+String(e.message||e);
  }
}

function renderRules(){
  $("#rulesContent").innerHTML="<h2>"+esc(SPEC.strategy)+"</h2><h3>Universe</h3><ul>"+SPEC.universe.map(x=>"<li>"+esc(x)+"</li>").join("")+"</ul><h3>Signal</h3><ul>"+SPEC.signal.map(x=>"<li>"+esc(x)+"</li>").join("")+"</ul><h3>Ranking</h3><p>"+esc(SPEC.ranking)+"</p><h3>Market risk / slots</h3><p>"+esc(SPEC.market_risk)+"</p><ul>"+Object.entries(SPEC.slots).map(([k,v])=>"<li><code>"+esc(k)+"</code> → "+v+" slot(s)</li>").join("")+"</ul><h3>Execution</h3><p>"+esc(SPEC.execution)+"</p><h3>Cash layer</h3><p>"+esc(SPEC.cash_layer)+"</p>";
  $("#governanceContent").innerHTML="<h2>版本治理</h2><p>当前唯一正式独立 Risk Alpha：<code>RISK-V1-STRICT-NEXT-OPEN</code>。</p><ul><li>Same-Close：历史执行前代。</li><li>Next-Open → T+6：执行时点对照，不是主版本。</li><li>3M Treasury：现金管理层，不是独立 Alpha。</li><li>100% Exposure：压力/对照版本，已拒绝为主版本。</li><li>Capital Layer V1：Core + 20% Risk V1 的组合资金层，不可与独立 Risk V1 双重计数。</li><li>任何规则变化必须建立新版本并重新开启 Forward freeze clock。</li></ul><h3>数据粒度</h3><p>Dashboard 明确区分 daily MTM、monthly evidence、metrics-only。没有日度证据的版本不会被插值成日度曲线。</p>";
}

(async()=>{
  bindTabs();
  [S,RISK,TBILL,MODEL,ANNUAL,MONTHLY,TRADES,FSTAT,FNAV,FTR,ACCOUNT,SPEC,EXEC,LEGACY,LEGACYDD,VERS,CAM,CMC,CAPAN,CRS,CDDA,CDDE,CCORR,CREG,CWORST,CRISIS,CAPDAILY,RCSTAT,RCSUM,RCDAILY,RCTRADES,RCSIGNALS,ORIGINAL_TRACES]=await Promise.all([
    json("data/summary.json"),csv("data/risk_daily_mtm.csv"),csv("data/treasury_daily_nav.csv"),csv("data/model_metrics.csv"),csv("data/annual_returns.csv"),csv("data/monthly_vs_indices.csv"),csv("data/trades_308.csv"),
    json("data/forward_status.json"),csv("data/forward_daily_nav.csv"),csv("data/forward_trades.csv"),json("data/account_state.json"),json("data/strategy_spec.json"),
    csv("data/execution_variants_daily.csv"),csv("data/legacy_monthly_cumulative_pct.csv"),csv("data/legacy_monthly_drawdown_pct.csv"),json("data/version_registry.json"),
    json("data/capital_audit_metrics.json"),csv("data/capital_marginal_curve.csv"),csv("data/capital_annual_performance.csv"),csv("data/capital_return_sources.csv"),
    csv("data/capital_drawdown_attribution.csv"),csv("data/capital_drawdown_episodes.csv"),csv("data/capital_correlation_summary.csv"),csv("data/capital_market_regime_summary.csv"),csv("data/capital_worst_20_days.csv"),csv("data/crisis_windows.csv"),csv("data/capital_daily_curve.csv"),
    json("data/recovered_core_status.json"),csv("data/recovered_core_account_summary.csv"),csv("data/recovered_core_daily.csv"),csv("data/recovered_core_trades.csv"),csv("data/recovered_core_signals.csv"),json("data/original_portfolio_risk_chart_traces.json")
  ]);
  $("#asof").textContent="HIST "+S.historical_window.end+" · RISK FWD "+(FSTAT.official_nav_rows?FNAV.at(-1)?.date:"PENDING")+" · CORE FWD "+(RCSTAT.market_last||"PENDING");
  renderHistory([EXEC[0].date,EXEC.at(-1).date]);bindHistory();
  window.__dashboardReady=true;
  $("#tradeSearch").oninput=e=>{
    if(renderedPanels.has("trades"))renderTrades(e.target.value);
  };
  refreshVisiblePlots("history");
})().catch(err=>{console.error(err);document.body.insertAdjacentHTML("beforeend","<div class='wrap bad'>Dashboard load error: "+esc(err.message||err)+"</div>")});