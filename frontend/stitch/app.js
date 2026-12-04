"use strict";
const screens = {
  overview_operations_control_extended: ["Overview", "overview"],
  geospatial_intelligence_gis_workspace: ["Mission Cartography", "geography"],
  mission_management_planning_registry: ["Mission Registry", "missions"],
  virtual_uav_fleet_equipment_registry: ["Virtual UAV Fleet", "fleet"],
  simulation_coverage_scenario_playback: ["Simulation Playback", "playback"],
  "06_simulation_fictional_coverage_workspace": ["Fictional Coverage", "coverage"],
  safety_and_alerts_event_incident_registry: ["Safety and Alerts", "safety"],
  "08_safety_and_alerts_incident_records": ["Incident Records", "incidents"],
  system_health_settings_diagnostics: ["Diagnostics", "health"],
  image_and_video_analysis_cv_review_workspace: ["Image Analysis", "image"],
  "10_video_analysis": ["Video Analysis", "video"],
  "11_environmental_study": ["Environmental Study", "water"],
  "12_analysis_history": ["Analysis History", "history"]
};
const id = location.pathname.split("/").pop().replace(/\.html$/, "");
const [label, mode] = screens[id];
const base = new URLSearchParams(location.search).get("api") || "http://127.0.0.1:8000";
async function api(path, options) {
  const apiUrl = new URL(base);
  if (!["http:", "https:"].includes(apiUrl.protocol) || !["127.0.0.1", "localhost", "[::1]"].includes(apiUrl.hostname)) {
    throw Error("Use an explicit loopback backend URL for this temporary client.");
  }
  const response = await fetch(new URL(path, apiUrl), options);
  if (response.status === 204) return null;
  const value = await response.json();
  if (!response.ok) throw Error(value.detail?.message || (typeof value.detail === "string" ? value.detail :
    Array.isArray(value.detail) ? value.detail.map(issue=>issue.msg).join("; ") : "HTTP " + response.status));
  return value;
}
const root = document.querySelector("main");
const sidebar = document.querySelector("aside nav") || document.querySelector("nav");
sidebar.replaceChildren();
sidebar.classList.add("stitch-nav");
for (const [key, [name]] of Object.entries(screens)) {
  const link = document.createElement("a");
  link.textContent = name;
  link.href = key + ".html" + location.search;
  if (id === key) link.setAttribute("aria-current", "page");
  sidebar.append(link);
}
const panel = document.createElement("section");
panel.className = "stitch-live";
if (mode==="geography") { root.inert=true; root.before(panel); panel.classList.add("stitch-cartography"); }
else if (mode) { root.replaceChildren(panel); root.classList.add("stitch-live-root"); }
else { root.before(panel); panel.classList.add("stitch-design"); }
function field(tag, text, parent = panel) {
  const node = document.createElement(tag);
  node.textContent = text;
  parent.append(node);
  return node;
}
field("h1", label);
if (mode) {
  const related = ["image", "video", "water", "history"].includes(mode)
    ? ["image", "video", "water", "history"] : ["overview", "health"];
  const tabs=field("nav", ""); tabs.className="stitch-tabs"; tabs.setAttribute("aria-label","Related screens");
  for(const [key,[name,context]] of Object.entries(screens)) {
    if (!related.includes(context)) continue;
    const link=field("a",name,tabs); link.href=key+".html"+location.search;
    if (key===id) link.setAttribute("aria-current","page");
  }
}
const status = field("p", mode ? "Loading…" : "Design preview · Example values and controls are inactive. Use Streamlit for this workflow.");
status.setAttribute("role", "status");
function button(name, callback, parent = panel) {
  const b = field("button", name, parent);
  b.onclick = async () => { try { await callback(b); } catch (error) { status.textContent = error.message; } };
  return b;
}
const pretty = value => JSON.stringify(value, null, 2);
async function history() {
  const page = await api("/api/analysis/history?limit=20");
  const list = field("ul", "");
  const output = field("pre", "");
  for (const item of page.items) button(item.kind + " · " + item.recorded_at,
    async () => { output.textContent = pretty(await api("/api/analysis/history/" + item.analysis_id)); }, field("li", "", list));
  status.textContent = page.items.length ? "Recent saved classifications" : "No archived classifications.";
}
function showResult(row, canvas, original, binary, opacity, output) {
  output.textContent = pretty(row.predictions ?? {kind: row.kind, timestamp_seconds: row.timestamp_seconds, limitations: row.limitations, model: row.model});
  if (!row.mask) return;
  binary.src = "data:image/png;base64," + row.mask.data;
  original.src = row.preview ? "data:image/jpeg;base64," + row.preview.data : "";
  if (!row.preview) return;
  const render = () => {
    if (!original.complete || !original.naturalWidth || !binary.complete || !binary.naturalWidth) return;
    canvas.width = row.mask.width;
    canvas.height = row.mask.height;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(original, 0, 0);
    const source = ctx.getImageData(0, 0, canvas.width, canvas.height);
    ctx.drawImage(binary, 0, 0);
    const mask = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    for (let i=0; i<mask.length; i+=4) {
      if (!mask[i]) continue;
      const a = Number(opacity.value) / 100;
      [0,175,230].forEach((channel, j) => { source.data[i+j] = source.data[i+j]*(1-a)+channel*a; });
    }
    ctx.putImageData(source, 0, 0);
  };
  original.onload = binary.onload = opacity.oninput = render;
  render();
}
async function media() {
  const limits = await api("/api/analysis/jobs/limits");
  const catalog = await api("/api/analysis/jobs/models");
  status.textContent = catalog.models.map(m => m.descriptor.identity.name + " · " + m.availability + " · " + m.descriptor.validation).join(" | ");
  field("p", "JPEG/PNG or prerecorded MP4/H.264 and WebM/VP8 or VP9. Water predictions are experimental and transient.");
  const input = field("input", ""); input.type = "file"; input.accept = ".jpg,.jpeg,.png,.mp4,.webm"; input.setAttribute("aria-label","Local media");
  const archive = field("input", "", field("label", "Archive completed classification ")); archive.type = "checkbox"; archive.disabled = mode === "water";
  const player = field("video", ""); player.controls = true; player.hidden = true;
  const still = field("img", ""); still.alt="Uploaded still"; still.hidden=true;
  const samples = field("select", ""); samples.setAttribute("aria-label","Sample timestamp");
  const output = field("pre", "");
  const opacity=field("input","",field("label","Water overlay opacity ")); opacity.type="range"; opacity.min="0"; opacity.max="100"; opacity.value="55";
  const canvas = field("canvas",""); const original=field("img",""); original.alt="Aligned source sample";
  const binary=field("img",""); binary.alt="Binary water mask";
  let job, url;
  const cancel = button("Cancel analysis", async () => api("/api/analysis/jobs/"+job+"/cancel",{method:"POST"})); cancel.disabled=true;
  button(mode === "water" ? "Generate experimental masks" : "Submit classification", async submit => {
    const file=input.files[0]; if(!file) throw Error("Choose a media file.");
    const ext=file.name.split(".").pop().toLowerCase();
    const mime={jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png",mp4:"video/mp4",webm:"video/webm"}[ext];
    if(!mime) throw Error("Unsupported media type.");
    const video=mime.startsWith("video/");
    if(file.size===0 || file.size>(video?limits.video_bytes:limits.image_bytes)) throw Error("Media exceeds configured limits or is empty.");
    submit.disabled=true; input.disabled=true; job=null;
    samples.replaceChildren(); output.textContent=""; original.removeAttribute("src"); binary.removeAttribute("src"); canvas.width=0;
    if(url)URL.revokeObjectURL(url); url=URL.createObjectURL(file);
    player.hidden=!video; still.hidden=video; (video?player:still).src=url;
    const endpoint=mode==="water"?(video?"water-video":"water"):(video?"video":"image");
    const rows=[];
    const render=row=>showResult(row,canvas,original,binary,opacity,output);
    samples.onchange=()=>{const row=rows[Number(samples.value)];if(row){player.currentTime=row.timestamp_seconds;render(row);}};
    try{
      status.textContent="Uploading…";
      const receipt=await api("/api/analysis/jobs/"+endpoint+"?archive="+(mode!=="water"&&archive.checked),{method:"POST",headers:{"Content-Type":mime},body:file});
      job=receipt.job_id; cancel.disabled=false; const path="/api/analysis/jobs/"+job;
      let cursor=0;
      while(true){
        const state=await api(path);
        status.textContent=state.state+" · "+state.progress.classified_units+" samples";
        if(video){
          let page;
          do {
            page=await api(path+"/frames?after_sequence="+cursor);
            for(const row of page.frames){const option=field("option",row.timestamp_seconds.toFixed(3)+" s",samples);option.value=rows.length;rows.push(row);if(rows.length===1)render(row);}
            cursor=page.next_after_sequence;
          } while(page.has_more);
        }
        if(state.state==="completed"){const result=await api(path+"/result");if(!video)render(result.result);break;}
        if(["cancelled","failed"].includes(state.state)){if(state.error)status.textContent+=" · "+state.error.message;break;}
        await new Promise(resolve=>setTimeout(resolve,650));
      }
    } finally{submit.disabled=false;input.disabled=false;cancel.disabled=true;}
  });
}
function recordInput(name, value="", parent=panel, tag="input") {
  const input=field(tag,"",field("label",name+" ",parent));
  input.value=value; return input;
}
const mutation=(method, body, headers={})=>({method,headers:{"Content-Type":"application/json",...headers},body:JSON.stringify(body)});
function selectRecord(name, rows, id, label, parent=panel) {
  const select=field("select","",field("label",name+" ",parent));
  field("option","Choose…",select).value="";
  for(const row of rows)field("option",label(row),select).value=row[id];
  return select;
}
async function workspace() {
  const body=field("section","");
  async function refresh(){
    status.textContent="Loading…"; body.replaceChildren();
    try{
      if(mode==="fleet") await fleet(body,refresh);
      else {
        const registry=await api("/api/missions");
        if(mode==="missions")await missions(body,registry.missions,refresh);
        else {
          if(!registry.missions.length) field("p","No mission records.",body);
          const pick=selectRecord("Mission",registry.missions,"mission_id",r=>r.name,body);
          const view=field("section","",body);
          button("Open mission view",async()=>{
            if(!pick.value) throw Error("Choose a mission.");
            view.replaceChildren();
            if(mode==="geography") await geography(view,pick.value);
            else if(mode==="coverage") {
              await coverage(view,pick.value);
            } else await playback(view,pick.value);
          },body);
        }
      }
      status.textContent="Backend connected";
    } catch(error){status.textContent="Workspace unavailable · "+error.message;}
  }
  button("Refresh workspace",refresh);
  await refresh();
}
function table(parent,rows,columns){
  if(!rows.length){field("p","No records.",parent);return;}
  const table=field("table","",parent); const head=field("tr","",field("thead","",table));
  columns.forEach(c=>field("th",c,head));
  const body=field("tbody","",table);
  for(const row of rows){const tr=field("tr","",body);row.forEach(v=>field("td",v??"—",tr));}
}
async function missions(parent,rows,refresh){
  if(!rows.length) field("p","No mission records.",parent);
  const pick=selectRecord("Mission record",rows,"mission_id",r=>r.name+" · "+r.status,parent);
  const edit=field("section","",parent);
  function editor(row){
    edit.replaceChildren(); const name=recordInput("Mission name",row?.name,edit);
    const objective=recordInput("Objective",row?.objective,edit);
    const description=recordInput("Description",row?.description,edit,"textarea");
    const types=["Search & Rescue","Disaster Assessment","Infrastructure Inspection","Aerial Mapping","Situational Awareness"];
    const type=selectRecord("Mission type",types.map(value=>({value})),"value",r=>r.value,edit);
    type.value=row?.mission_type || types[0];
    let pending;
    button(row?"Save mission changes":"Create mission",async b=>{
      b.disabled=true;
      const payload={name:name.value,objective:objective.value,description:description.value,mission_type:type.value};
      try{
        if(row)await api("/api/missions/"+row.mission_id,mutation("PUT",payload));
        else {
          const fingerprint=JSON.stringify(payload);
          if(pending?.fingerprint!==fingerprint)pending={fingerprint,key:crypto.randomUUID()};
          await api("/api/missions",mutation("POST",payload,{"Idempotency-Key":pending.key}));
          pending=null;
        }
        await refresh();
      }finally{b.disabled=false;}
    },edit);
    if(!row)return;
    table(edit,(row.history||[]).map(h=>[h.timestamp,h.event,h.status]),["Time","Event","Status"]);
    const next=selectRecord("Next status",row.allowed_transitions.map(value=>({value})),"value",r=>r.value,edit);
    button("Apply status",async()=>{if(!next.value)throw Error("Choose a status.");await api("/api/missions/"+row.mission_id+"/status",mutation("POST",{status:next.value}));await refresh();},edit);
    const confirm=recordInput("Confirm mission deletion","",edit);confirm.type="checkbox";
    button("Delete mission",async()=>{if(!confirm.checked)throw Error("Confirm deletion.");await api("/api/missions/"+row.mission_id,{method:"DELETE"});await refresh();},edit);
  }
  pick.onchange=()=>editor(rows.find(r=>r.mission_id===pick.value));editor();
}
async function geography(parent,id) {
  const path="/api/missions/"+id;const row=await api(path);
  const summary=row.search_area_summary;
  field("p",summary ? "Area "+summary.area_km2+" km² · Perimeter "+summary.perimeter_km+" km · "+summary.vertex_count+" vertices" : "No saved polygon.",parent);
  const input=recordInput("Polygon GeoJSON",row.search_area?pretty(row.search_area):"",parent,"textarea");
  button("Validate and save polygon",async()=>{
    let area;try{area=JSON.parse(input.value);}catch{throw Error("Enter valid GeoJSON.");}
    await api(path,mutation("PUT",{search_area:area}));
    parent.replaceChildren();await geography(parent,id);
  },parent);
}
async function coverage(parent,id) {
  const path="/api/coverage/"+id;
  const board=await api(path);
  const {uavs}=await api("/api/fleet");
  const coord=await api("/api/coordination");
  const assigned=coord.assignments.filter(a=>a.mission_id===id);
  const assignedIds=new Set(assigned.map(a=>a.uav_id));
  const name=uav=>uavs.find(r=>r.uav_id===uav)?.display_name||uav;
  field("p","[SIM] Fictional board · "+board.layout,parent);
  table(parent,board.regions.map(r=>[r.region_id,r.visited?"Visited":"Pending",r.association?name(r.association.uav_id):"Unassigned"]),["Region","Scripted progress","Virtual UAV"]);
  const refresh=async()=>{parent.replaceChildren();await coverage(parent,id);};
  const free=selectRecord("Available virtual UAV",uavs.filter(r=>r.available),"uav_id",r=>r.display_name,parent);
  button("Associate UAV with mission",async()=>{if(!free.value)throw Error("Choose an available UAV.");await api("/api/coordination/assignments",mutation("POST",{mission_id:id,uav_id:free.value}));await refresh();},parent);
  const region=selectRecord("Fictional region",board.regions,"region_id",r=>r.region_id,parent);
  const participant=selectRecord("Associated UAV",uavs.filter(r=>assignedIds.has(r.uav_id)),"uav_id",r=>r.display_name,parent);
  const change=async uav_id=>{if(!region.value)throw Error("Choose a region.");await api(path+"/regions/"+region.value,mutation("PUT",{uav_id}));await refresh();};
  button("Bind UAV to region",async()=>{if(!participant.value)throw Error("Choose an associated UAV.");await change(participant.value);},parent);
  button("Clear region binding",async()=>change(null),parent);
}
async function fleet(parent,refresh){
  const {uavs}=await api("/api/fleet");
  table(parent,uavs.map(r=>[r.display_name,r.status,r.battery_pct+"%",r.available?"Available":"Assigned"]),["Virtual UAV [SIM]","Registry state","Battery [SIM]","Availability"]);
  const pick=selectRecord("Virtual UAV",uavs,"uav_id",r=>r.display_name,parent);
  const name=recordInput("Virtual UAV name","",parent);
  pick.onchange=()=>{name.value=uavs.find(r=>r.uav_id===pick.value)?.display_name||"";};
  button("Add virtual UAV",async()=>{await api("/api/fleet/uavs",mutation("POST",{display_name:name.value}));await refresh();},parent);
  button("Rename virtual UAV",async()=>{if(!pick.value)throw Error("Choose a virtual UAV.");await api("/api/fleet/uavs/"+pick.value,mutation("PATCH",{display_name:name.value}));await refresh();},parent);
  const confirm=recordInput("Confirm virtual UAV removal","",parent);confirm.type="checkbox";
  button("Remove virtual UAV",async()=>{if(!pick.value||!confirm.checked)throw Error("Select and confirm removal.");await api("/api/fleet/uavs/"+pick.value,{method:"DELETE"});await refresh();},parent);
}
async function playback(parent,id){
  const sessions=await api("/api/simulation?mission_id="+encodeURIComponent(id));
  if(!sessions.length){
    field("p","No configured session.",parent);
    if(mode==="playback"){
      const board=await api("/api/coverage/"+id);
      const rows=board.regions.filter(r=>r.association);
      const pick=selectRecord("Bound regions",rows,"region_id",r=>r.region_id,parent);
      pick.multiple=true;
      button("Configure fictional session",async()=>{
        const chosen=[...pick.selectedOptions].filter(r=>r.value).map(r=>rows.find(row=>row.region_id===r.value).association.uav_id);
        if(!chosen.length)throw Error("Choose at least one bound region.");
        await api("/api/simulation",mutation("POST",{mission_id:id,uav_ids:chosen}));
        parent.replaceChildren();await playback(parent,id);
      },parent);
    }
    return;
  }
  const path="/api/simulation/"+sessions[0].session_id;
  const update=async()=>{parent.replaceChildren();await playback(parent,id);};
  if(mode==="incidents"||mode==="safety"){
    const result=await api(path+(mode==="incidents"?"/incidents":"/safety"));
    const rows=result.incidents||result.demonstrations;
    table(parent,rows.map(r=>[r.category||r.preset_id,r.status,r.uav_id||r.incident_id]),["Category [SIM]","State","Reference"]);
    const incident=mode==="incidents";
    const pick=selectRecord("Record",rows,incident?"incident_id":"demonstration_id",r=>r.category||r.preset_id,parent);
    const details=field("pre","",parent);
    button("Open record details",async()=>{if(!pick.value)throw Error("Choose a record.");details.textContent=pretty(await api(path+(incident?"/incidents/":"/safety/")+pick.value));},parent);
    if(incident)for(const action of ["acknowledge","resolve"])button(action+" incident",async()=>{
      if(!pick.value)throw Error("Choose an incident.");
      await api(path+"/incidents/"+pick.value+"/"+action,{method:"POST"});await update();
    },parent);
  } else {
    const frame=await api(path+"/snapshot");
    field("p","[SIM] "+frame.state.status+" · "+frame.state.clock.elapsed_seconds.toFixed(2)+" s",parent);
    table(parent,frame.telemetry.uavs.map(r=>[r.uav_id,r.region_id,r.activity,r.battery_percent]),["Participant","Fictional region","Activity","Battery [SIM]"]);
    const confirm=recordInput("Confirm playback reset","",parent);confirm.type="checkbox";
    for(const action of frame.state.allowed_actions)button(action,async()=>{
      if(action==="reset"&&!confirm.checked)throw Error("Confirm reset.");
      await api(path+"/controls",mutation("POST",{action}));await update();
    },parent);
    button("Refresh playback",update,parent);
    const speed=recordInput("Playback speed",frame.state.clock.speed,parent);
    speed.type="number";speed.min="0.25";speed.max="4";speed.step="0.25";
    button("Set playback speed",async()=>{await api(path+"/speed",mutation("PUT",{speed:Number(speed.value)}));await update();},parent);
  }
}
async function start() {
  if (!mode) {
    root.inert=true;
    return;
  }
  if (mode==="health" || mode==="overview") {
    const summary=field("dl","");
    const detail=field("details","");
    field("summary","Technical response",detail);
    const output=field("pre","",detail);
    async function refresh(){
      output.textContent="";
      summary.replaceChildren();
      const health=await api("/api/health");
      const result=mode==="overview"?await api("/api/overview"):health;
      const metrics = mode === "overview"
        ? {"Mission records":result.mission_count, "Virtual UAVs [SIM]":result.virtual_uavs,
           "Assigned UAVs [SIM]":result.assigned_uavs,"Active incidents [SIM]":result.active_incidents,
           "Playback battery [SIM]":result.playback_mean_battery == null ? "No playback samples" : result.playback_mean_battery+"%"}
        : {"API version":health.version,"Database":health.database,"Service time":health.timestamp};
      for (const [key,value] of Object.entries(metrics)) {
        field("dt",key,summary);
        field("dd",String(value),summary);
      }
      output.textContent=pretty(result);
      status.textContent="Backend connected · "+health.database;
    }
    button("Refresh",refresh);
    await refresh();
  } else if(mode==="history") await history();
  else if (["image","video","water"].includes(mode)) await media();
  else await workspace();
}
start().catch(error=>{status.textContent="Backend unavailable or request failed · "+error.message;});
