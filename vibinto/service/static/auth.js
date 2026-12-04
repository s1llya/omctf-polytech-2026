const mode=document.body.dataset.authMode;
const form=document.querySelector('#auth-form');
const errorBox=document.querySelector('#auth-error');
const submit=document.querySelector('#auth-submit');
const requested=new URLSearchParams(location.search).get('next');
const destination=requested&&(/^\/chat\/\d+\/\d+$/.test(requested)||requested==='/chats')?requested:'/chats';
if(requested)document.querySelector('#auth-alternate').href+=`?next=${encodeURIComponent(destination)}`;

async function request(path,body){
  const response=await fetch(path,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  let data={};try{data=await response.json()}catch{}
  if(!response.ok)throw Error(data.error||`Ошибка HTTP ${response.status}`);
}

fetch('/api/me',{credentials:'same-origin'}).then(response=>{if(response.ok)location.replace(destination)}).catch(()=>{});
form.addEventListener('submit',async event=>{
  event.preventDefault();
  errorBox.hidden=true;
  submit.disabled=true;
  const credentials={login:form.elements.login.value.trim(),password:form.elements.password.value};
  try{
    if(mode==='register')await request('/api/register',credentials);
    await request('/api/login',credentials);
    location.replace(destination);
  }catch(error){
    errorBox.textContent=error.message||'Не удалось войти. Попробуй ещё раз.';
    errorBox.hidden=false;
    submit.disabled=false;
  }
});
