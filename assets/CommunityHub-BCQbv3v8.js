import{j as o}from"./jsx-runtime-u17CrQMm.js";import{r as g}from"./index-CIUdwW_V.js";import{Q as f,O,E as N,a2 as P,i as E}from"./theme-CIz_m4t7.js";import{t as s,e as I,aP as _,ab as S,aq as L}from"./settingsMirror-D5ijywTp.js";import{i as F,d as T,t as G}from"./updater-wYWx0KyY.js";import{S as A}from"./translate-Bcfl9MQP.js";import{s as B,a as v}from"./ajustes-CDOSQHsO.js";import{a as R,k as D,p as K,b as j}from"./LookStudio-uEJA1Wvi.js";import{b as x,u as H}from"./storeControls-KmJutI_a.js";import"./rank-6lEe0ME3.js";import"./ime-CfRrzRSh.js";import"./dockExtras-CxPH-MHl.js";import"./trash-OM7Lfyoh.js";import"./refresh-cw-xdRgCU4K.js";import"./power-DSoUdVXt.js";import"./leaf-DZ87aXqb.js";import"./log-out-BcPttEEx.js";import"./undo-2-DLdodTr2.js";import"./index-U2U1vLnt.js";import"./match-DrRJGvdU.js";import"./flowers-BRmXdM5m.js";import"./petals-Kr6D0Mt5.js";import"./BloomBadge-CiAz4o8c.js";import"./iconColors-BLiL5gD9.js";import"./EdgeSurface-C-yZzybc.js";import"./index-gpei6R-t.js";import"./IconTonePicker-DyphhnO_.js";import"./themes-Bip_BfV1.js";/* empty css            *//* empty css             */import"./type-BmXs7EcN.js";import"./waves-horizontal-TfzVJfPL.js";import"./image-CLwp79to.js";import"./flower-2-k8-5BuQ6.js";import"./mouse-pointer-2-C1tYsdfk.js";import"./shapes-iVV63LMY.js";import"./check-Dz78Qtex.js";import"./copy-DopTfDSr.js";import"./lists-CMpmMHpM.js";const U=["look","profile","script"],c={author:"Bloom Plus",license:"GPL-3.0"},u=(e,t)=>({...c,id:e,kind:"look",recipe:{...O,...t}}),W=[u("salt-dawn",{material:"frosted",geometry:"soft",palette:{...f("#f7e9ec","#c2416b"),opacity:.86,blur:30},motion:"silk-slow"}),u("illimani-dusk",{material:"frosted",palette:{...f("#2a1a2e","#ff9d5c"),opacity:.84,blur:28},flowerFinish:"duotone",motion:"silk-slow"}),u("night-terminal",{material:"solid",geometry:"sharp",palette:{...f("#070b08","#5ee68a"),opacity:1,blur:0},font:"custom:Cascadia Mono",flowerFinish:"mono-dot",flowerShape:"squircle",motion:"zero-motion"}),{...c,id:"deep-focus",kind:"profile",settings:{"bloom-dock-mode":"peek","bloom-dock-badges":"false","bloom-dock-flash-alerts":"false","bloom-notch-notifications-enabled":"false","bloom-notice-music":"false","bloom-media-visualizer-enabled":"false","bloom-notch-glow-always":"false"}},{...c,id:"on-stage",kind:"profile",settings:{"bloom-dock-mode":"peek","bloom-notch-mode":"peek","bloom-hide-from-capture":"true","bloom-notch-notifications-enabled":"false","bloom-dock-flash-alerts":"false","bloom-volume-edge-enabled":"false","bloom-brightness-edge-enabled":"false"}},{...c,id:"local-ip",kind:"script",filename:"local-ip.ps1",source:`# @bloom.title {{title}}
# @bloom.keywords ip address network red direccion
# @bloom.mode clipboard

# The network that has a way out, and not the ones of virtual machines.
$network = Get-NetIPConfiguration |
    Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq 'Up' } |
    Select-Object -First 1
if (-not $network) {
    [Console]::Error.WriteLine('There is no network')
    exit 1
}
$network.IPv4Address | Select-Object -First 1 -ExpandProperty IPAddress
`},{...c,id:"free-space",kind:"script",filename:"free-space.ps1",source:`# @bloom.title {{title}}
# @bloom.keywords disk drive storage disco almacenamiento
# @bloom.mode toast

# Only the drives inside this PC: a network one could take long to answer.
Get-CimInstance Win32_LogicalDisk -Filter 'DriveType = 3' | ForEach-Object {
    '{0} {1:N0} GB / {2:N0} GB' -f $_.DeviceID, ($_.FreeSpace / 1GB), ($_.Size / 1GB)
}
`},{...c,id:"one-line",kind:"script",filename:"one-line.ps1",source:`# @bloom.title {{title}}
# @bloom.keywords clipboard paste join pdf portapapeles pegar unir
# @bloom.mode clipboard

# So that accents arrive whole.
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
$text = Get-Clipboard -Raw
if (-not $text) {
    [Console]::Error.WriteLine('There is no text copied')
    exit 1
}
[Console]::Out.Write(($text -replace '\\s*\\r?\\n\\s*', ' ').Trim())
`},{...c,id:"file-hash",kind:"script",filename:"file-hash.ps1",source:`# @bloom.title {{title}}
# @bloom.keywords hash checksum sha256 verify verificar
# @bloom.mode clipboard
# @bloom.arg1 C:\\file.zip

param([string]$Path)

# "Copy as path" puts quotes around it.
$file = Get-FileHash -LiteralPath $Path.Trim('"') -Algorithm SHA256 -ErrorAction Stop
$file.Hash.ToLower()
`}];new Set(["general","appearance","dock","notch","overlays"].flatMap(B).filter(e=>F(e)&&!/^bloom-(?:privacy|live|agent)-|monitor/.test(e)));const q=({source:e},t)=>e.replace("{{title}}",()=>t),y=({id:e})=>s(`platform6b.hub.items.${e}.name`),w=({id:e})=>s(`platform6b.hub.items.${e}.text`),$=({author:e,license:t})=>s("platform6b.hub.by",{author:e,license:t}),h=e=>W.filter(t=>t.kind===e);function z({item:e}){const{busy:t,run:a,note:d}=x(),i=y(e),r=()=>a("platform6b.hub.failed",async()=>{const l={...e.recipe,name:i},n=D(K(N(j)),l);if(await _({...P(l),[j]:JSON.stringify(n)}))return s("platform6b.hub.lookOn")});return o.jsxs("li",{className:"hub-look",children:[o.jsx(R,{recipe:e.recipe}),o.jsx("span",{className:"hub-name",children:i}),o.jsx("span",{className:"hub-text",children:w(e)}),o.jsx("span",{className:"hub-text",children:$(e)}),o.jsx("button",{type:"button",className:"settings-button",disabled:t,"aria-label":`${s("platform6b.hub.use")}: ${i}`,onClick:()=>{r()},children:s("platform6b.hub.use")}),d]})}const k="bloom-profiles";function M({item:e}){const{busy:t,run:a,note:d}=x(),i=`hub-${e.id}`,r=T(H(k)).some(m=>m.id===i),l=y(e),n=()=>a("platform6b.hub.failed",async()=>{const m={id:i,name:l,settings:e.settings,pinned_apps:null,rules:[]},b=G(S(k),m);if(await L(k,b))return s("platform6b.hub.profileAdded")}),p=I("platform6b.hub.changes",Object.keys(e.settings).length);return o.jsxs(o.Fragment,{children:[o.jsx(v,{label:l,desc:`${w(e)}. ${p}. ${$(e)}`,children:o.jsx("button",{type:"button",className:"settings-button",disabled:t||r,"aria-label":`${s(r?"platform6b.hub.added":"platform6b.hub.addProfile")}: ${l}`,onClick:()=>{n()},children:s(r?"platform6b.hub.added":"platform6b.hub.addProfile")})}),d]})}function Y({item:e}){const{busy:t,run:a,note:d}=x(),[i,r]=g.useState(!1),l=g.useId(),n=y(e),p=q(e,n),m=()=>a("platform6b.hub.failed",async()=>{const b=await E("install_script_command",{filename:e.filename,source:p});r(!1);const C=S(A)==="true";return s(C?"platform6b.hub.saved":"platform6b.hub.savedOff",{file:b||e.filename})});return o.jsxs(o.Fragment,{children:[o.jsx(v,{label:n,desc:`${w(e)}. ${$(e)}`,children:o.jsx("button",{type:"button",className:"settings-button","aria-expanded":i,"aria-controls":i?l:void 0,"aria-label":`${s("platform6b.hub.seeCode")}: ${n}`,onClick:()=>r(!i),children:s("platform6b.hub.seeCode")})}),i&&o.jsxs("div",{id:l,className:"hub-code",children:[o.jsx("pre",{tabIndex:0,"aria-label":s("platform6b.hub.codeOf",{name:n}),children:p}),o.jsx("p",{children:s("platform6b.hub.warning")}),o.jsxs("div",{className:"hub-choice",children:[o.jsx("button",{type:"button",className:"settings-button",disabled:t,onClick:()=>{m()},children:s("platform6b.hub.save")}),o.jsx("button",{type:"button",className:"settings-button",onClick:()=>r(!1),children:s("platform6b.hub.cancel")})]})]}),d]})}function Fe(){const e=g.useId();return o.jsx("div",{className:"hub",children:U.map(t=>o.jsxs("section",{"aria-labelledby":`${e}-${t}`,children:[o.jsx("h3",{id:`${e}-${t}`,children:s(`platform6b.hub.kinds.${t}`)}),t==="look"&&o.jsx("ul",{className:"look-gallery",children:h("look").map(a=>o.jsx(z,{item:a},a.id))}),t==="profile"&&h("profile").map(a=>o.jsx(M,{item:a},a.id)),t==="script"&&h("script").map(a=>o.jsx(Y,{item:a},a.id))]},t))})}export{Fe as default};
