// The site cannot create a shortcut on its own. Always keep the manual
// directions available, even when the browser never offers an install event.
function shortcutGuide({userAgent:ua,platform,maxTouchPoints}){
  const appleTouch=/iPad|iPhone|iPod/.test(ua)||(platform==='MacIntel'&&maxTouchPoints>1);
  if(appleTouch)return {
    title:'Add to Home Screen',
    steps:[
      'In Safari, tap <b>Share</b> <span class="share-symbol" aria-hidden="true">↑</span>. You may need to open the page menu first.',
      'Scroll down and tap <b>Add to Home Screen</b>.',
      'Keep the name <b>PortWay</b> and tap <b>Add</b>.'
    ]
  };
  if(/Android/i.test(ua))return {
    title:'Add to Home Screen',
    steps:[
      'Open the <b>⋮</b> menu in your browser.',
      'Choose <b>Add to Home screen</b> or <b>Install and create shortcut</b>.',
      'Choose <b>Create shortcut</b> if shown, then tap <b>Add</b>.'
    ]
  };
  if(/Macintosh/.test(ua)&&/Safari/.test(ua)&&!/Chrome|Chromium|Edg\//.test(ua))return {
    title:'Add to Dock',
    steps:['Open the <b>File</b> menu in Safari.','Choose <b>Add to Dock</b>.','Keep the name <b>PortWay</b> and click <b>Add</b>.']
  };
  if(/Chrome|Chromium/.test(ua)&&!/Edg\/|OPR\//.test(ua))return {
    title:'Create a desktop shortcut',
    steps:['Open the <b>⋮</b> menu in Chrome.','Choose <b>Cast, save, and share</b>, then <b>Create shortcut</b>.','Name the shortcut <b>PortWay</b> and click <b>Create</b>.']
  };
  return {
    title:'Create a desktop shortcut',
    steps:['Resize your browser so you can see your desktop.','Drag the site icon next to the address bar onto your desktop.']
  };
}

export function setupShortcuts(){
  const $=id=>document.getElementById(id);
  const dialog=$('shortcut-dialog'),offer=$('shortcut-offer'),native=$('browser-install');
  // A phone can briefly load the previous cached HTML with the new scripts
  // if it goes offline mid-update. Keep parking search and GPS usable.
  if(!offer||!dialog)return;
  const mode=matchMedia('(display-mode: standalone), (display-mode: minimal-ui), (display-mode: window-controls-overlay)');
  const key='portway-shortcut-dismissed';
  const guide=shortcutGuide(navigator);
  let dismissed=false,installed=false,pending=null;
  try{dismissed=sessionStorage.getItem(key)==='yes';}catch{}
  $('shortcut-heading').textContent=guide.title;
  $('shortcut-caption').textContent=guide.title;
  $('shortcut-steps').innerHTML=guide.steps.map(step=>'<li>'+step+'</li>').join('');

  function render(){
    const standalone=installed||mode.matches||navigator.standalone===true;
    offer.hidden=$('install-compact').hidden=standalone||dismissed;
    $('install').hidden=standalone;
    native.hidden=standalone||!pending;
    if(standalone&&dialog.open)dialog.close();
  }
  function dismiss(){
    dismissed=true;
    try{sessionStorage.setItem(key,'yes');}catch{}
    render();
  }
  function added(){
    installed=true;
    pending=null;
    dismiss();
  }
  function openGuide(){
    if(!dialog.open)dialog.showModal();
  }
  $('install-app').onclick=$('install-compact').onclick=$('install').onclick=openGuide;
  $('dismiss-install').onclick=dismiss;
  $('close-shortcut').onclick=()=>dialog.close();
  $('finish-shortcut').onclick=()=>{dialog.close();dismiss();};
  dialog.addEventListener('click',event=>{
    if(event.target!==dialog)return;
    const rect=dialog.getBoundingClientRect();
    if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)dialog.close();
  });

  // A deferred browser prompt can be consumed only once and only on a tap.
  window.addEventListener('beforeinstallprompt',event=>{
    event.preventDefault();
    pending=event;
    render();
  });
  native.onclick=async()=>{
    if(!pending)return;
    const event=pending;
    pending=null;
    render();
    try{
      const answer=await event.prompt();
      const choice=answer??await event.userChoice;
      if(choice?.outcome==='accepted')added();
    }catch{/* An expired browser prompt leaves the shortcut instructions open. */}
  };
  window.addEventListener('appinstalled',added);
  mode.addEventListener?.('change',render);
  window.addEventListener('pageshow',render);
  render();
}
