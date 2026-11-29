const initialParams=new URLSearchParams(location.search);
const memberPath=location.pathname.replace(/\/$/,"")==="/membru";
const memberInstall=memberPath||initialParams.get("acces")==="membru"||initialParams.has("membru");
const appManifest=document.createElement("link");
appManifest.rel="manifest";
appManifest.href=memberInstall?"/manifest-member.json":"/manifest.json";
document.head.appendChild(appManifest);
if(memberInstall){
  if(!memberPath)history.replaceState(null,"","/membru");
}
