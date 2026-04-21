
/* Telegram: credenciais carregadas dinamicamente do IndexedDB */
let _telegramToken = '';
let _telegramChatId1 = '';
let _telegramChatId2 = '';

const DB_NAME = 'IndAguaLiriosDB';
const DB_VERSION = 46;
const ALL_STORES = [
  'empresa_config','clientes','funcionarios','fornecedores','produtos','insumos',
  'compras','movimentos_estoque','telegram_queue','tipos_custos','custos_lancamentos',
  'vendas','vale','limites_credito','folha_pagamento','financeiro_lancamentos',
  'configuracoes','usuarios','logs_sistema','backups','producoes','configuracoes_telegram',
  'fechamentos_caixa','contas_pagar','cidades','comodato_movimentacoes','documentos_arvore','documentos_escada','patrimonio_bens','rh_faltas',
  'backup_snapshots'
];
let db = null;
let carrinho=[];
let isProcessing=false;

function ensureStores(database){
  ALL_STORES.forEach((s)=>{ if(!database.objectStoreNames.contains(s)){ database.createObjectStore(s,{keyPath:'id'}); } });
}
function initDB(){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open(DB_NAME,DB_VERSION);
    req.onupgradeneeded=(e)=>ensureStores(e.target.result);
    req.onsuccess=async(e)=>{ db=e.target.result; await seedEmpresaConfig(); await seedCidades(); resolve(db); };
    req.onerror=()=>reject(req.error);
  });
}
function seedEmpresaConfig(){
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('empresa_config','readwrite');
    tx.objectStore('empresa_config').put({id:1,nome:'Grupo Leorne',updatedAt:new Date().toISOString()});
    tx.oncomplete=()=>resolve(); tx.onerror=()=>reject(tx.error); tx.onabort=()=>reject(tx.error||new Error('Falha ao gravar empresa_config.'));
  });
}
async function seedCidades(){
  const existentes=await reqToPromise(getStore('cidades').getAll());
  if(existentes.length>0) return;
  const cidadesSeed=[
    {id:idGen(),nome:'Santana do Acaraú',estado:'CE',criadoEm:new Date().toISOString()},
    {id:idGen()+1,nome:'Sobral',estado:'CE',criadoEm:new Date().toISOString()},
    {id:idGen()+2,nome:'Fortaleza',estado:'CE',criadoEm:new Date().toISOString()},
    {id:idGen()+3,nome:'Massapê',estado:'CE',criadoEm:new Date().toISOString()},
    {id:idGen()+4,nome:'Meruoca',estado:'CE',criadoEm:new Date().toISOString()},
    {id:idGen()+5,nome:'Acaraú',estado:'CE',criadoEm:new Date().toISOString()}
  ];
  const tx=db.transaction('cidades','readwrite');
  cidadesSeed.forEach(c=>tx.objectStore('cidades').put(c));
  await txToPromise(tx);
}
function getStore(name, mode='readonly'){ return db.transaction(name,mode).objectStore(name); }
function reqToPromise(req){ return new Promise((resolve,reject)=>{ req.onsuccess=()=>resolve(req.result); req.onerror=()=>reject(req.error); }); }
function txToPromise(tx){ return new Promise((resolve,reject)=>{ tx.oncomplete=()=>resolve(); tx.onerror=()=>reject(tx.error); tx.onabort=()=>reject(tx.error||new Error('Transação abortada.')); }); }
function idGen(){ return Date.now()+Math.floor(Math.random()*1000); }
function esc(v){ return String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#039;'); }
function formatDateBR(v){ if(!v) return ''; const p=v.split('-'); return p.length===3?`${p[2]}/${p[1]}/${p[0]}`:v; }
function moneyBR(v){ return Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}); }
function currentStock(item){ return Number(item.estoqueAtual ?? item.estoqueInicial ?? 0); }
function showScreen(id){ document.querySelectorAll('.screen').forEach((s)=>{ s.classList.add('hidden'); s.classList.remove('active'); }); const t=document.getElementById(id); if(t){ t.classList.remove('hidden'); t.classList.add('active'); } }
async function fetchAllSorted(store,key='nome',desc=false){ const items=await reqToPromise(getStore(store).getAll()); if(desc){ return items.sort((a,b)=>String(b[key]??'').localeCompare(String(a[key]??''))); } return items.sort((a,b)=>String(a[key]??'').localeCompare(String(b[key]??''))); }
function setTodayIfEmpty(id){ const el=document.getElementById(id); if(el && !el.value) el.value=new Date().toISOString().slice(0,10); }
function renderEntityList(listId,totalId,items,emptyText,renderHtml,bindActions){
  const list=document.getElementById(listId);
  const total=document.getElementById(totalId);
  if(total) total.textContent = items.length===1 ? '1 item' : `${items.length} itens`;
  if(!list) return;
  if(!items.length){ list.innerHTML=`<div class="empty-list">${emptyText}</div>`; return; }
  list.innerHTML = items.map(renderHtml).join('');
  if(bindActions) bindActions(list);
}
function actionButtons(id){
  return `<div class="row-actions"><button class="btn-small js-edit" data-id="${id}" type="button">Editar</button><button class="btn-danger js-delete" data-id="${id}" type="button">Excluir</button></div>`;
}

/* ========== CLIENTES ========== */
function resetClienteForm(){ const f=document.getElementById('cliente-form'); if(f) f.reset(); document.getElementById('cliente-id').value=''; document.getElementById('cliente-limite-credito').value='0'; document.getElementById('btn-salvar-cliente').textContent='Salvar Cliente'; }
async function salvarCliente(event){
  event.preventDefault();
  const idVal=document.getElementById('cliente-id').value.trim();
  const obj={ id:idVal?Number(idVal):idGen(), nome:document.getElementById('cliente-nome').value.trim(), documento:document.getElementById('cliente-documento').value.trim(), telefone:document.getElementById('cliente-telefone').value.trim(), cidade:document.getElementById('cliente-cidade').value.trim(), limiteCredito:Number(document.getElementById('cliente-limite-credito').value||0), endereco:(document.getElementById('cliente-endereco')?document.getElementById('cliente-endereco').value.trim():''), observacao:(document.getElementById('cliente-observacao')?document.getElementById('cliente-observacao').value.trim():''), updatedAt:new Date().toISOString() };
  if(!obj.nome) return alert('Informe o nome do cliente.');
  const isNovoCliente = !idVal;
  const limiteExistente=await reqToPromise(getStore('limites_credito').get(obj.id));
  const saldoDevedorAtual=limiteExistente?Number(limiteExistente.saldoDevedor||0):0;
  const tx=db.transaction(['clientes','limites_credito'],'readwrite');
  tx.objectStore('clientes').put(obj);
  tx.objectStore('limites_credito').put({id:obj.id,clienteId:obj.id,clienteNome:obj.nome,limite:obj.limiteCredito,saldoDevedor:saldoDevedorAtual,updatedAt:new Date().toISOString()});
  await txToPromise(tx);
  if(isNovoCliente){ await enviarNotificacaoTelegram(`🧑 Novo cliente cadastrado: ${obj.nome} | Limite: ${moneyBR(obj.limiteCredito)}`); }
  else { await enviarNotificacaoTelegram(`✏️ Cliente atualizado: ${obj.nome}`); }
  resetClienteForm(); await renderClientes(); await carregarClientesVenda();
}
async function editarCliente(id){ const x=await reqToPromise(getStore('clientes').get(id)); if(!x) return; document.getElementById('cliente-id').value=x.id; document.getElementById('cliente-nome').value=x.nome||''; document.getElementById('cliente-documento').value=x.documento||''; document.getElementById('cliente-telefone').value=x.telefone||''; document.getElementById('cliente-cidade').value=x.cidade||''; document.getElementById('cliente-limite-credito').value=Number(x.limiteCredito||0); if(document.getElementById('cliente-endereco')) document.getElementById('cliente-endereco').value=x.endereco||''; if(document.getElementById('cliente-observacao')) document.getElementById('cliente-observacao').value=x.observacao||''; document.getElementById('btn-salvar-cliente').textContent='Atualizar Cliente'; }
async function excluirCliente(id){ const cliente=await reqToPromise(getStore('clientes').get(id)); if(!confirm(`Tem certeza que deseja excluir "${cliente.nome}"? Esta ação não pode ser desfeita.`)) return; const tx=db.transaction(['clientes','limites_credito'],'readwrite'); tx.objectStore('clientes').delete(id); tx.objectStore('limites_credito').delete(id); await txToPromise(tx); resetClienteForm(); await renderClientes(); await carregarClientesVenda(); }
async function renderClientes(){
  const items=await fetchAllSorted('clientes');
  const limites=await fetchAllSorted('limites_credito');
  const mapa=new Map(limites.map(x=>[Number(x.clienteId||x.id), Number(x.saldoDevedor||0)]));
  renderEntityList('clientes-lista','clientes-total',items,'Nenhum cliente cadastrado ainda.',
    (x)=>`<article class="entity-item"><div class="row-head"><div><h4 class="entity-name">${esc(x.nome)}</h4><p class="entity-meta">${x.cidade?`Cidade: ${esc(x.cidade)}<br>`:''}Limite de Crédito: ${esc(moneyBR(x.limiteCredito))}<br>Dívida Atual: ${esc(moneyBR(mapa.get(Number(x.id))||0))}${x.documento?`<br>CPF/CNPJ: ${esc(x.documento)}`:''}${x.telefone?`<br>Telefone: ${esc(x.telefone)}`:''}${x.endereco?`<br>Endereço: ${esc(x.endereco)}`:''}${x.observacao?`<br>Obs: ${esc(x.observacao)}`:''}</p></div>${actionButtons(x.id)}</div></article>`,
    (list)=>{ list.querySelectorAll('.js-edit').forEach((b)=>b.addEventListener('click',()=>editarCliente(Number(b.dataset.id)))); list.querySelectorAll('.js-delete').forEach((b)=>b.addEventListener('click',()=>excluirCliente(Number(b.dataset.id)))); }
  );
}

/* ========== FUNCIONARIOS ========== */
function resetFuncionarioForm(){ const f=document.getElementById('funcionario-form'); if(f) f.reset(); document.getElementById('funcionario-id').value=''; if(document.getElementById('funcionario-salario-base')) document.getElementById('funcionario-salario-base').value='0'; document.getElementById('btn-salvar-funcionario').textContent='Salvar Funcionário'; }
async function salvarFuncionario(event){ event.preventDefault(); const idVal=document.getElementById('funcionario-id').value.trim(); const obj={ id:idVal?Number(idVal):idGen(), nome:document.getElementById('funcionario-nome').value.trim(), cpf:document.getElementById('funcionario-cpf').value.trim(), telefone:document.getElementById('funcionario-telefone').value.trim(), funcao:document.getElementById('funcionario-funcao').value.trim(), salarioBase:Number(document.getElementById('funcionario-salario-base') ? document.getElementById('funcionario-salario-base').value || 0 : 0), rg:(document.getElementById('funcionario-rg')?document.getElementById('funcionario-rg').value.trim():''), dataAdmissao:(document.getElementById('funcionario-data-admissao')?document.getElementById('funcionario-data-admissao').value:''), tipoContrato:(document.getElementById('funcionario-tipo-contrato')?document.getElementById('funcionario-tipo-contrato').value:''), chavePix:(document.getElementById('funcionario-chave-pix')?document.getElementById('funcionario-chave-pix').value.trim():''), updatedAt:new Date().toISOString() }; if(!obj.nome) return alert('Informe o nome do funcionário.'); const isNovo = !idVal; const tx=db.transaction('funcionarios','readwrite'); tx.objectStore('funcionarios').put(obj); await txToPromise(tx); if(isNovo){ await enviarNotificacaoTelegram(`👥 Novo funcionário: ${obj.nome} | Função: ${obj.funcao||'-'} | Salário: ${moneyBR(obj.salarioBase)}`); } resetFuncionarioForm(); await renderFuncionarios(); }
async function editarFuncionario(id){ const x=await reqToPromise(getStore('funcionarios').get(id)); if(!x) return; document.getElementById('funcionario-id').value=x.id; document.getElementById('funcionario-nome').value=x.nome||''; document.getElementById('funcionario-cpf').value=x.cpf||''; document.getElementById('funcionario-telefone').value=x.telefone||''; document.getElementById('funcionario-funcao').value=x.funcao||''; if(document.getElementById('funcionario-salario-base')) document.getElementById('funcionario-salario-base').value=Number(x.salarioBase||0); if(document.getElementById('funcionario-rg')) document.getElementById('funcionario-rg').value=x.rg||''; if(document.getElementById('funcionario-data-admissao')) document.getElementById('funcionario-data-admissao').value=x.dataAdmissao||''; if(document.getElementById('funcionario-tipo-contrato')) document.getElementById('funcionario-tipo-contrato').value=x.tipoContrato||''; if(document.getElementById('funcionario-chave-pix')) document.getElementById('funcionario-chave-pix').value=x.chavePix||''; document.getElementById('btn-salvar-funcionario').textContent='Atualizar Funcionário'; }
async function excluirFuncionario(id){ const func=await reqToPromise(getStore('funcionarios').get(id)); if(!confirm(`Tem certeza que deseja excluir "${func.nome}"? Esta ação não pode ser desfeita.`)) return; const tx=db.transaction('funcionarios','readwrite'); tx.objectStore('funcionarios').delete(id); await txToPromise(tx); resetFuncionarioForm(); await renderFuncionarios(); }
async function renderFuncionarios(){ const items=await fetchAllSorted('funcionarios'); const todasFaltas=await reqToPromise(getStore('rh_faltas').getAll()); const faltasMap=new Map(); todasFaltas.forEach(f=>{const k=f.funcionarioId; faltasMap.set(k,(faltasMap.get(k)||0)+1);}); renderEntityList('funcionarios-lista','funcionarios-total',items,'Nenhum funcionário cadastrado ainda.', (x)=>{const qtdF=faltasMap.get(x.id)||0; return `<article class="entity-item"><div class="row-head"><div><h4 class="entity-name">${esc(x.nome)}</h4><p class="entity-meta">${x.cpf?`CPF: ${esc(x.cpf)}<br>`:''}${x.rg?`RG: ${esc(x.rg)}<br>`:''}${x.telefone?`Telefone: ${esc(x.telefone)}<br>`:''}${x.funcao?`Função: ${esc(x.funcao)}<br>`:''}${x.tipoContrato?`Contrato: ${esc(x.tipoContrato)}<br>`:''}Salário Base: ${esc(moneyBR(x.salarioBase||0))}${x.dataAdmissao?`<br>Admissão: ${formatDateBR(x.dataAdmissao)}`:''}${x.chavePix?`<br>Pix: ${esc(x.chavePix)}`:''}${qtdF>0?`<br><strong style="color:#b91c1c;">Faltas registradas: ${qtdF}</strong>`:''}</p></div><div class="row-actions"><button class="btn-small js-edit" data-id="${x.id}" type="button">Editar</button><button class="btn-danger js-delete" data-id="${x.id}" type="button">Excluir</button></div></div></article>`;}, (list)=>{ list.querySelectorAll('.js-edit').forEach((b)=>b.addEventListener('click',()=>editarFuncionario(Number(b.dataset.id)))); list.querySelectorAll('.js-delete').forEach((b)=>b.addEventListener('click',()=>excluirFuncionario(Number(b.dataset.id)))); }); }

/* ========== FALTAS DE FUNCIONÁRIOS v2.8 ========== */
async function abrirPainelFaltas(funcId, funcNome){
  const panel = document.getElementById('faltas-panel-'+funcId);
  if(!panel) return;
  if(panel.style.display==='block'){ panel.style.display='none'; return; }
  panel.style.display='block';
  const hoje = new Date().toISOString().slice(0,10);
  panel.innerHTML = `<div style="margin-bottom:10px;"><strong>Lançar Falta — ${esc(funcNome)}</strong></div><div style="display:flex;gap:8px;align-items:flex-end;flex-wrap:wrap;"><div class="field" style="flex:1;min-width:150px;"><label for="falta-data-${funcId}">Data da Falta</label><input id="falta-data-${funcId}" type="date" value="${hoje}" style="width:100%;padding:6px 8px;border:1px solid #cbd5e1;border-radius:8px;" /></div><button class="btn-primary btn-small js-salvar-falta" data-id="${funcId}" data-nome="${esc(funcNome)}" type="button" style="height:36px;">Registrar Falta</button></div><div id="faltas-lista-${funcId}" style="margin-top:10px;"><div class="empty-list">Carregando...</div></div>`;
  panel.querySelector('.js-salvar-falta').addEventListener('click', async()=>{
    const dataFalta = document.getElementById('falta-data-'+funcId).value;
    if(!dataFalta) return alert('Informe a data da falta.');
    await salvarFalta(funcId, funcNome, dataFalta);
  });
  await renderFaltasPainel(funcId);
}
async function salvarFalta(funcId, funcNome, dataFalta){
  const todasFaltas = await reqToPromise(getStore('rh_faltas').getAll());
  const duplicada = todasFaltas.find(f => f.funcionarioId===funcId && f.data===dataFalta);
  if(duplicada) return alert('Já existe uma falta registrada para este funcionário nesta data.');
  const obj = { id:idGen(), funcionarioId:funcId, funcionarioNome:funcNome, data:dataFalta, criadoEm:new Date().toISOString() };
  const tx = db.transaction('rh_faltas','readwrite');
  tx.objectStore('rh_faltas').put(obj);
  await txToPromise(tx);
  await renderFaltasPainel(funcId);
  await renderFuncionarios();
  const panel = document.getElementById('faltas-panel-'+funcId);
  if(panel) panel.style.display='block';
  await renderFaltasPainel(funcId);
}
async function excluirFalta(faltaId, funcId){
  if(!confirm('Deseja excluir esta falta?')) return;
  const tx = db.transaction('rh_faltas','readwrite');
  tx.objectStore('rh_faltas').delete(faltaId);
  await txToPromise(tx);
  await renderFaltasPainel(funcId);
  await renderFuncionarios();
  const panel = document.getElementById('faltas-panel-'+funcId);
  if(panel) panel.style.display='block';
  await renderFaltasPainel(funcId);
}
async function renderFaltasPainel(funcId){
  const container = document.getElementById('faltas-lista-'+funcId);
  if(!container) return;
  const todasFaltas = await reqToPromise(getStore('rh_faltas').getAll());
  const faltas = todasFaltas.filter(f=>f.funcionarioId===funcId).sort((a,b)=>b.data.localeCompare(a.data));
  if(!faltas.length){ container.innerHTML='<div class="empty-list" style="font-size:0.85rem;">Nenhuma falta registrada.</div>'; return; }
  container.innerHTML = faltas.map(f=>`<div style="display:flex;justify-content:space-between;align-items:center;padding:4px 0;border-bottom:1px solid #fde68a;font-size:0.88rem;"><span>${formatDateBR(f.data)}</span><button class="btn-danger btn-small js-excluir-falta" data-id="${f.id}" data-func="${funcId}" type="button" style="padding:2px 8px;font-size:0.78rem;">Excluir</button></div>`).join('');
  container.querySelectorAll('.js-excluir-falta').forEach(b=>b.addEventListener('click',()=>excluirFalta(Number(b.dataset.id),Number(b.dataset.func))));
}
/* ========== MODAL DE FALTAS v2.8.1 ========== */
async function abrirModalFaltas(){
  const modal = document.getElementById('modal-faltas');
  if(!modal) return;
  const sel = document.getElementById('modal-falta-funcionario');
  const funcs = await fetchAllSorted('funcionarios');
  sel.innerHTML = '<option value="">Selecione o funcion\u00e1rio...</option>' + funcs.map(f=>`<option value="${f.id}">${esc(f.nome)}</option>`).join('');
  document.getElementById('modal-falta-data').value = new Date().toISOString().slice(0,10);
  await renderUltimasFaltasModal();
  modal.style.display='flex';
}
async function confirmarFaltaModal(){
  const funcId = Number(document.getElementById('modal-falta-funcionario').value);
  if(!funcId) return alert('Selecione um funcion\u00e1rio.');
  const funcNome = document.getElementById('modal-falta-funcionario').selectedOptions[0].textContent;
  const dataFalta = document.getElementById('modal-falta-data').value;
  if(!dataFalta) return alert('Informe a data da falta.');
  await salvarFalta(funcId, funcNome, dataFalta);
  await renderUltimasFaltasModal();
  alert('Falta registrada com sucesso!');
}
async function renderUltimasFaltasModal(){
  const container = document.getElementById('modal-faltas-ultimas');
  if(!container) return;
  const todasFaltas = await reqToPromise(getStore('rh_faltas').getAll());
  const ultimas = todasFaltas.sort((a,b)=>(b.criadoEm||'').localeCompare(a.criadoEm||'')).slice(0,5);
  if(!ultimas.length){ container.innerHTML='<div class="empty-list" style="font-size:0.85rem;">Nenhuma falta registrada.</div>'; return; }
  container.innerHTML = ultimas.map(f=>`<div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px solid #fde68a;"><span><strong>${esc(f.funcionarioNome||'')}</strong> &mdash; ${formatDateBR(f.data)}</span><button class="btn-danger btn-small js-excluir-falta-modal" data-id="${f.id}" data-func="${f.funcionarioId}" type="button" style="padding:2px 8px;font-size:0.78rem;">Excluir</button></div>`).join('');
  container.querySelectorAll('.js-excluir-falta-modal').forEach(b=>b.addEventListener('click', async()=>{ await excluirFalta(Number(b.dataset.id), Number(b.dataset.func)); await renderUltimasFaltasModal(); }));
}

async function contarFaltasMes(funcId, mes, ano){
  const prefix = `${ano}-${String(mes).padStart(2,'0')}`;
  const todasFaltas = await reqToPromise(getStore('rh_faltas').getAll());
  return todasFaltas.filter(f=>f.funcionarioId===funcId && f.data && f.data.startsWith(prefix)).length;
}
function calcularDescontoFaltas(salarioBase, qtdFaltas){
  if(!qtdFaltas || qtdFaltas<=0) return 0;
  return (salarioBase / 30) * qtdFaltas;
}

/* ========== FORNECEDORES ========== */
function resetFornecedorForm(){ const f=document.getElementById('fornecedor-form'); if(f) f.reset(); document.getElementById('fornecedor-id').value=''; document.getElementById('btn-salvar-fornecedor').textContent='Salvar Fornecedor'; }
async function salvarFornecedor(event){ event.preventDefault(); const idVal=document.getElementById('fornecedor-id').value.trim(); const obj={ id:idVal?Number(idVal):idGen(), nome:document.getElementById('fornecedor-nome').value.trim(), documento:document.getElementById('fornecedor-documento').value.trim(), telefone:document.getElementById('fornecedor-telefone').value.trim(), cidade:document.getElementById('fornecedor-cidade').value.trim(), endereco:(document.getElementById('fornecedor-endereco')?document.getElementById('fornecedor-endereco').value.trim():''), email:(document.getElementById('fornecedor-email')?document.getElementById('fornecedor-email').value.trim():''), observacao:(document.getElementById('fornecedor-observacao')?document.getElementById('fornecedor-observacao').value.trim():''), updatedAt:new Date().toISOString() }; if(!obj.nome) return alert('Informe o nome do fornecedor.'); const tx=db.transaction('fornecedores','readwrite'); tx.objectStore('fornecedores').put(obj); await txToPromise(tx); resetFornecedorForm(); await renderFornecedores(); await carregarFornecedoresCompra(); }
async function editarFornecedor(id){ const x=await reqToPromise(getStore('fornecedores').get(id)); if(!x) return; document.getElementById('fornecedor-id').value=x.id; document.getElementById('fornecedor-nome').value=x.nome||''; document.getElementById('fornecedor-documento').value=x.documento||''; document.getElementById('fornecedor-telefone').value=x.telefone||''; document.getElementById('fornecedor-cidade').value=x.cidade||''; if(document.getElementById('fornecedor-endereco')) document.getElementById('fornecedor-endereco').value=x.endereco||''; if(document.getElementById('fornecedor-email')) document.getElementById('fornecedor-email').value=x.email||''; if(document.getElementById('fornecedor-observacao')) document.getElementById('fornecedor-observacao').value=x.observacao||''; document.getElementById('btn-salvar-fornecedor').textContent='Atualizar Fornecedor'; }
async function excluirFornecedor(id){ const forn=await reqToPromise(getStore('fornecedores').get(id)); if(!confirm(`Tem certeza que deseja excluir "${forn.nome}"? Esta ação não pode ser desfeita.`)) return; const tx=db.transaction('fornecedores','readwrite'); tx.objectStore('fornecedores').delete(id); await txToPromise(tx); resetFornecedorForm(); await renderFornecedores(); await carregarFornecedoresCompra(); }
async function renderFornecedores(){ const items=await fetchAllSorted('fornecedores'); renderEntityList('fornecedores-lista','fornecedores-total',items,'Nenhum fornecedor cadastrado ainda.', (x)=>`<article class="entity-item"><div class="row-head"><div><h4 class="entity-name">${esc(x.nome)}</h4><p class="entity-meta">${x.documento?`CNPJ/CPF: ${esc(x.documento)}<br>`:''}${x.telefone?`Telefone: ${esc(x.telefone)}<br>`:''}${x.cidade?`Cidade: ${esc(x.cidade)}<br>`:''}${x.endereco?`Endereço: ${esc(x.endereco)}<br>`:''}${x.email?`E-mail: ${esc(x.email)}<br>`:''}${x.observacao?`Obs: ${esc(x.observacao)}`:''}</p></div>${actionButtons(x.id)}</div></article>`, (list)=>{ list.querySelectorAll('.js-edit').forEach((b)=>b.addEventListener('click',()=>editarFornecedor(Number(b.dataset.id)))); list.querySelectorAll('.js-delete').forEach((b)=>b.addEventListener('click',()=>excluirFornecedor(Number(b.dataset.id)))); }); }

/* ========== INSUMOS ========== */
function resetInsumoForm(){ const f=document.getElementById('insumo-form'); if(f) f.reset(); document.getElementById('insumo-id').value=''; document.getElementById('insumo-estoque-inicial').value='0'; document.getElementById('btn-salvar-insumo').textContent='Salvar Insumo'; }
async function salvarInsumo(event){ event.preventDefault(); const idVal=document.getElementById('insumo-id').value.trim(); const nome=document.getElementById('insumo-nome').value.trim(); const estoqueInicial=Number(document.getElementById('insumo-estoque-inicial').value||0); if(!nome) return alert('Informe o nome do insumo.'); const original=idVal?await reqToPromise(getStore('insumos').get(Number(idVal))):null; const isNovo = !idVal; const obj={ id:idVal?Number(idVal):idGen(), nome, estoqueInicial, estoqueAtual:original?currentStock(original):estoqueInicial, estoqueMinimo:Number(document.getElementById('insumo-estoque-minimo')?document.getElementById('insumo-estoque-minimo').value||0:0), observacao:(document.getElementById('insumo-observacao')?document.getElementById('insumo-observacao').value.trim():''), updatedAt:new Date().toISOString() }; const tx=db.transaction('insumos','readwrite'); tx.objectStore('insumos').put(obj); await txToPromise(tx); if(isNovo){ await enviarNotificacaoTelegram(`🧪 Novo insumo cadastrado: ${obj.nome} | Estoque inicial: ${obj.estoqueInicial}`); } resetInsumoForm(); await renderInsumos(); await carregarProdutoSelect(); await carregarItensCompra(); await renderProdutos(); }
async function editarInsumo(id){ const x=await reqToPromise(getStore('insumos').get(id)); if(!x) return; document.getElementById('insumo-id').value=x.id; document.getElementById('insumo-nome').value=x.nome||''; document.getElementById('insumo-estoque-inicial').value=Number(x.estoqueInicial||0); if(document.getElementById('insumo-estoque-minimo')) document.getElementById('insumo-estoque-minimo').value=Number(x.estoqueMinimo||0); if(document.getElementById('insumo-observacao')) document.getElementById('insumo-observacao').value=x.observacao||''; document.getElementById('btn-salvar-insumo').textContent='Atualizar Insumo'; }
async function excluirInsumo(id){ const ins=await reqToPromise(getStore('insumos').get(id)); if(!confirm(`Tem certeza que deseja excluir "${ins.nome}"? Esta ação não pode ser desfeita.`)) return; const tx=db.transaction('insumos','readwrite'); tx.objectStore('insumos').delete(id); await txToPromise(tx); resetInsumoForm(); await renderInsumos(); await carregarProdutoSelect(); await carregarItensCompra(); await renderProdutos(); }
async function renderInsumos(){ const items=await fetchAllSorted('insumos'); renderEntityList('insumos-lista','insumos-total',items,'Nenhum insumo cadastrado ainda.', (x)=>`<article class="entity-item"><div class="row-head"><div><h4 class="entity-name">${esc(x.nome)}</h4><p class="entity-meta">Saldo Atual: ${esc(String(currentStock(x)))}${x.estoqueMinimo?` | Mín: ${x.estoqueMinimo}`:''}${x.observacao?`<br>Obs: ${esc(x.observacao)}`:''}</p></div>${actionButtons(x.id)}</div></article>`, (list)=>{ list.querySelectorAll('.js-edit').forEach((b)=>b.addEventListener('click',()=>editarInsumo(Number(b.dataset.id)))); list.querySelectorAll('.js-delete').forEach((b)=>b.addEventListener('click',()=>excluirInsumo(Number(b.dataset.id)))); }); }

/* ========== TIPOS DE CUSTOS ========== */
function resetTipoCustoForm(){ const f=document.getElementById('tipo-custo-form'); if(f) f.reset(); document.getElementById('tipo-custo-id').value=''; document.getElementById('btn-salvar-tipo-custo').textContent='Salvar Tipo'; }
async function salvarTipoCusto(event){ event.preventDefault(); const idVal=document.getElementById('tipo-custo-id').value.trim(); const obj={ id:idVal?Number(idVal):idGen(), nome:document.getElementById('tipo-custo-nome').value.trim(), observacao:document.getElementById('tipo-custo-observacao').value.trim(), updatedAt:new Date().toISOString() }; if(!obj.nome) return alert('Informe o nome do tipo de custo.'); const tx=db.transaction('tipos_custos','readwrite'); tx.objectStore('tipos_custos').put(obj); await txToPromise(tx); resetTipoCustoForm(); await renderTiposCustos(); }
async function editarTipoCusto(id){ const x=await reqToPromise(getStore('tipos_custos').get(id)); if(!x) return; document.getElementById('tipo-custo-id').value=x.id; document.getElementById('tipo-custo-nome').value=x.nome||''; document.getElementById('tipo-custo-observacao').value=x.observacao||''; document.getElementById('btn-salvar-tipo-custo').textContent='Atualizar Tipo'; }
async function excluirTipoCusto(id){ const tipo=await reqToPromise(getStore('tipos_custos').get(id)); if(!confirm(`Tem certeza que deseja excluir "${tipo.nome}"? Esta ação não pode ser desfeita.`)) return; const tx=db.transaction('tipos_custos','readwrite'); tx.objectStore('tipos_custos').delete(id); await txToPromise(tx); resetTipoCustoForm(); await renderTiposCustos(); }
async function renderTiposCustos(){ const items=await fetchAllSorted('tipos_custos'); renderEntityList('tipos-custos-lista','tipos-custos-total',items,'Nenhum tipo de custo cadastrado ainda.', (x)=>`<article class="entity-item"><div class="row-head"><div><h4 class="entity-name">${esc(x.nome)}</h4><p class="entity-meta">${x.observacao?esc(x.observacao):'Sem observação.'}</p></div>${actionButtons(x.id)}</div></article>`, (list)=>{ list.querySelectorAll('.js-edit').forEach((b)=>b.addEventListener('click',()=>editarTipoCusto(Number(b.dataset.id)))); list.querySelectorAll('.js-delete').forEach((b)=>b.addEventListener('click',()=>excluirTipoCusto(Number(b.dataset.id)))); }); }

/* ========== CIDADES ========== */
function resetCidadeForm(){ const f=document.getElementById('cidade-form'); if(f) f.reset(); document.getElementById('cidade-id').value=''; document.getElementById('cidade-estado').value='CE'; document.getElementById('btn-salvar-cidade').textContent='Salvar Cidade'; }
async function salvarCidade(event){
  event.preventDefault();
  const idVal=document.getElementById('cidade-id').value.trim();
  const obj={ id:idVal?Number(idVal):idGen(), nome:document.getElementById('cidade-nome').value.trim(), estado:document.getElementById('cidade-estado').value.trim()||'CE', criadoEm:new Date().toISOString() };
  if(!obj.nome) return alert('Informe o nome da cidade.');
  const tx=db.transaction('cidades','readwrite');
  tx.objectStore('cidades').put(obj);
  await txToPromise(tx);
  resetCidadeForm(); await renderCidades(); await carregarCidadesSelect();
}
async function editarCidade(id){ const x=await reqToPromise(getStore('cidades').get(id)); if(!x) return; document.getElementById('cidade-id').value=x.id; document.getElementById('cidade-nome').value=x.nome||''; document.getElementById('cidade-estado').value=x.estado||'CE'; document.getElementById('btn-salvar-cidade').textContent='Atualizar Cidade'; }
async function excluirCidade(id){ const c=await reqToPromise(getStore('cidades').get(id)); if(!confirm(`Tem certeza que deseja excluir "${c.nome}"? Esta ação não pode ser desfeita.`)) return; const tx=db.transaction('cidades','readwrite'); tx.objectStore('cidades').delete(id); await txToPromise(tx); resetCidadeForm(); await renderCidades(); await carregarCidadesSelect(); }
async function renderCidades(){
  const items=await fetchAllSorted('cidades');
  renderEntityList('cidades-lista','cidades-total',items,'Nenhuma cidade cadastrada ainda.',
    (x)=>`<article class="entity-item"><div class="row-head"><div><h4 class="entity-name">${esc(x.nome)}</h4><p class="entity-meta">Estado: ${esc(x.estado||'CE')}</p></div>${actionButtons(x.id)}</div></article>`,
    (list)=>{ list.querySelectorAll('.js-edit').forEach((b)=>b.addEventListener('click',()=>editarCidade(Number(b.dataset.id)))); list.querySelectorAll('.js-delete').forEach((b)=>b.addEventListener('click',()=>excluirCidade(Number(b.dataset.id)))); }
  );
}
async function carregarCidadesSelect(){
  const cidades=await fetchAllSorted('cidades');
  /* Popula todos os selects de cidade na página */
  document.querySelectorAll('.cidade-select').forEach((sel)=>{
    const valorAtual=sel.value;
    sel.innerHTML='<option value="">Selecione a Cidade</option>';
    cidades.forEach((c)=>{ const o=document.createElement('option'); o.value=c.nome; o.textContent=`${c.nome} - ${c.estado}`; sel.appendChild(o); });
    if(valorAtual) sel.value=valorAtual;
  });
}

/* ========== PRODUTOS ========== */
function resetProdutoForm(){ const f=document.getElementById('produto-form'); if(f) f.reset(); document.getElementById('produto-id').value=''; document.getElementById('produto-estoque-inicial').value='0'; document.getElementById('produto-preco-venda').value='0'; document.getElementById('btn-salvar-produto').textContent='Salvar Produto'; document.getElementById('ficha-tecnica-lista').innerHTML=''; adicionarLinhaFichaTecnica(); }
async function montarSelectInsumos(selectEl, selectedId=''){ const insumos=await fetchAllSorted('insumos'); selectEl.innerHTML='<option value="">Selecione o insumo</option>'; insumos.forEach((i)=>{ const o=document.createElement('option'); o.value=String(i.id); o.textContent=i.nome; if(String(i.id)===String(selectedId)) o.selected=true; selectEl.appendChild(o); }); }
function adicionarLinhaFichaTecnica(){ const container=document.getElementById('ficha-tecnica-lista'); if(!container) return; const row=document.createElement('div'); row.className='recipe-row'; row.innerHTML=`<select class="insumo-select"><option value="">Selecione insumo</option></select><input type="number" class="insumo-qtd" min="0.01" step="0.01" placeholder="Qtd" /><button type="button" class="btn-small btn-danger js-remove-linha">Remover</button>`; container.appendChild(row); montarSelectInsumos(row.querySelector('.insumo-select')); row.querySelector('.js-remove-linha').addEventListener('click',(e)=>{ e.preventDefault(); row.remove(); }); }
async function salvarProduto(event){ event.preventDefault(); const idVal=document.getElementById('produto-id').value.trim(); const nome=document.getElementById('produto-nome').value.trim(); const estoqueInicial=Number(document.getElementById('produto-estoque-inicial').value||0); const precoVenda=Number(document.getElementById('produto-preco-venda').value||0); if(!nome) return alert('Informe o nome do produto.'); const original=idVal?await reqToPromise(getStore('produtos').get(Number(idVal))):null; const isNovo = !idVal; const obj={ id:idVal?Number(idVal):idGen(), nome, estoqueInicial, estoqueAtual:original?currentStock(original):estoqueInicial, precoVenda, codigo:(document.getElementById('produto-codigo')?document.getElementById('produto-codigo').value.trim():''), estoqueMinimo:Number(document.getElementById('produto-estoque-minimo')?document.getElementById('produto-estoque-minimo').value||0:0), observacao:(document.getElementById('produto-observacao')?document.getElementById('produto-observacao').value.trim():''), updatedAt:new Date().toISOString() }; const linhas=document.querySelectorAll('#ficha-tecnica-lista .recipe-row'); const receita=[]; linhas.forEach((linha)=>{ const insumoId=Number(linha.querySelector('.insumo-select').value); const qtd=Number(linha.querySelector('.insumo-qtd').value||0); if(insumoId && qtd>0) receita.push({insumoId, quantidade:qtd}); }); obj.receita=receita; const tx=db.transaction('produtos','readwrite'); tx.objectStore('produtos').put(obj); await txToPromise(tx); if(isNovo){ await enviarNotificacaoTelegram(`📦 Novo produto cadastrado: ${obj.nome} | Preço: ${moneyBR(obj.precoVenda)}`); } resetProdutoForm(); await renderProdutos(); await carregarProdutoSelect(); await carregarProdutosVenda(); }
async function editarProduto(id){ const x=await reqToPromise(getStore('produtos').get(id)); if(!x) return; document.getElementById('produto-id').value=x.id; document.getElementById('produto-nome').value=x.nome||''; document.getElementById('produto-estoque-inicial').value=Number(x.estoqueInicial||0); document.getElementById('produto-preco-venda').value=Number(x.precoVenda||0); if(document.getElementById('produto-codigo')) document.getElementById('produto-codigo').value=x.codigo||''; if(document.getElementById('produto-estoque-minimo')) document.getElementById('produto-estoque-minimo').value=Number(x.estoqueMinimo||0); if(document.getElementById('produto-observacao')) document.getElementById('produto-observacao').value=x.observacao||''; document.getElementById('btn-salvar-produto').textContent='Atualizar Produto'; const container=document.getElementById('ficha-tecnica-lista'); container.innerHTML=''; (x.receita||[]).forEach((r)=>{ const row=document.createElement('div'); row.className='recipe-row'; row.innerHTML=`<select class="insumo-select"><option value="">Selecione insumo</option></select><input type="number" class="insumo-qtd" min="0.01" step="0.01" placeholder="Qtd" /><button type="button" class="btn-small btn-danger js-remove-linha">Remover</button>`; container.appendChild(row); montarSelectInsumos(row.querySelector('.insumo-select'), r.insumoId); row.querySelector('.insumo-qtd').value=r.quantidade; row.querySelector('.js-remove-linha').addEventListener('click',(e)=>{ e.preventDefault(); row.remove(); }); }); adicionarLinhaFichaTecnica(); }
async function excluirProduto(id){ const prod=await reqToPromise(getStore('produtos').get(id)); if(!confirm(`Tem certeza que deseja excluir "${prod.nome}"? Esta ação não pode ser desfeita.`)) return; const tx=db.transaction('produtos','readwrite'); tx.objectStore('produtos').delete(id); await txToPromise(tx); resetProdutoForm(); document.getElementById('produto-detalhe').innerHTML='Clique em um produto para visualizar os insumos vinculados.'; await renderProdutos(); await carregarProdutoSelect(); await carregarItensCompra(); await carregarProdutosVenda(); await refreshProducaoMetricas(); }
async function renderProdutos(){ const items=await fetchAllSorted('produtos'); renderEntityList('produtos-lista','produtos-total',items,'Nenhum produto cadastrado ainda.', (x)=>`<article class="entity-item"><div class="row-head"><div><h4 class="entity-name">${esc(x.nome)}</h4><p class="entity-meta">${x.codigo?`Cód: ${esc(x.codigo)} | `:''}Estoque: ${esc(String(currentStock(x)))}${x.estoqueMinimo?` | Mín: ${x.estoqueMinimo}`:''}<br>Preço de Venda: ${esc(moneyBR(x.precoVenda||0))}${x.observacao?`<br>Obs: ${esc(x.observacao)}`:''}</p></div><button class="btn-small js-view-receita" data-id="${x.id}" type="button">Ver Receita</button>${actionButtons(x.id)}</div></article>`, (list)=>{ list.querySelectorAll('.js-edit').forEach((b)=>b.addEventListener('click',()=>editarProduto(Number(b.dataset.id)))); list.querySelectorAll('.js-delete').forEach((b)=>b.addEventListener('click',()=>excluirProduto(Number(b.dataset.id)))); list.querySelectorAll('.js-view-receita').forEach((b)=>b.addEventListener('click',async()=>{ const prod=await reqToPromise(getStore('produtos').get(Number(b.dataset.id))); if(!prod) return; let html='<strong>'+esc(prod.nome)+'</strong><br>'; if(prod.receita && prod.receita.length>0){ const insumos=await fetchAllSorted('insumos'); const mapaIns=new Map(insumos.map(i=>[i.id, i.nome])); prod.receita.forEach((r)=>{ html+=`• ${esc(mapaIns.get(r.insumoId)||'Insumo removido')} x ${r.quantidade}<br>`; }); } else { html+='Sem insumos vinculados.'; } document.getElementById('produto-detalhe').innerHTML=html; })); }); }

/* ========== VENDAS — SISTEMA DE 4 GAVETAS ========== */
async function carregarClientesVenda(){ const sel=document.getElementById('venda-cliente-id'); if(!sel) return; const items=await fetchAllSorted('clientes'); sel.innerHTML='<option value="">Selecione</option>'; items.forEach((c)=>{ const o=document.createElement('option'); o.value=String(c.id); o.textContent=c.nome; sel.appendChild(o); }); }
async function carregarProdutosVenda(){ const sel=document.getElementById('venda-produto-id'); if(!sel) return; const items=await fetchAllSorted('produtos'); sel.innerHTML='<option value="">Selecione</option>'; items.forEach((p)=>{ const o=document.createElement('option'); o.value=String(p.id); o.textContent=`${p.nome} (Estoque: ${currentStock(p)})`; sel.appendChild(o); }); }
function atualizarPrecoVenda(){ const sel=document.getElementById('venda-produto-id'); const precoEl=document.getElementById('venda-preco-unitario'); if(!sel||!precoEl) return; const prodId=Number(sel.value); if(!prodId){ precoEl.value='0'; return; } reqToPromise(getStore('produtos').get(prodId)).then((p)=>{ if(p) precoEl.value=Number(p.precoVenda||0); atualizarSubtotalItemVenda(); }); }
function atualizarSubtotalItemVenda(){ const qtd=Number(document.getElementById('venda-quantidade').value||0); const preco=Number(document.getElementById('venda-preco-unitario').value||0); document.getElementById('venda-subtotal-item').value=(qtd*preco).toFixed(2); }
async function atualizarLimiteDisponivel(){
  const clienteId=Number(document.getElementById('venda-cliente-id').value);
  const box=document.getElementById('venda-limite-box');
  const creditoBox=document.getElementById('venda-credito-cliente-box');
  const creditoValorEl=document.getElementById('venda-credito-valor');
  if(!clienteId){ box.textContent='Selecione um cliente'; if(creditoBox) creditoBox.classList.add('hidden'); return; }
  const reg=await reqToPromise(getStore('limites_credito').get(clienteId));
  const limite=Number(reg?.limite||0);
  const devedor=Number(reg?.saldoDevedor||0);
  const credito=Number(reg?.saldoCredito||0);
  box.textContent=`Limite: ${moneyBR(limite)} | Dívida: ${moneyBR(devedor)} | Disponível: ${moneyBR(limite-devedor)}`;
  /* Mostrar caixa de crédito se houver */
  if(creditoBox && creditoValorEl){
    if(credito > 0){
      creditoValorEl.textContent = moneyBR(credito);
      creditoBox.classList.remove('hidden');
      creditoBox.style.display='flex';
    } else {
      creditoBox.classList.add('hidden');
    }
  }
}
function validarLimiteVenda(){}
async function adicionarItemAoPedido(){ const prodId=Number(document.getElementById('venda-produto-id').value); const qtd=Number(document.getElementById('venda-quantidade').value||0); const preco=Number(document.getElementById('venda-preco-unitario').value||0); if(!prodId || qtd<=0 || preco<=0) return alert('Selecione um produto, quantidade e preço válidos.'); const prod=await reqToPromise(getStore('produtos').get(prodId)); if(!prod) return alert('Produto não encontrado.'); carrinho.push({produtoId:prodId, produtoNome:prod.nome, quantidade:qtd, precoUnitario:preco, subtotal:qtd*preco}); renderCarrinho(); document.getElementById('venda-produto-id').value=''; document.getElementById('venda-quantidade').value='1'; document.getElementById('venda-preco-unitario').value='0'; document.getElementById('venda-subtotal-item').value='0'; }
function renderCarrinho(){ const lista=document.getElementById('venda-carrinho-lista'); if(!lista) return; if(!carrinho.length){ lista.innerHTML='<div class="empty-list">Carrinho vazio.</div>'; document.getElementById('venda-total').value='0'; return; } let total=0; lista.innerHTML=carrinho.map((item,i)=>{ total+=item.subtotal; return `<article class="entity-item"><div class="row-head"><div><h4 class="entity-name">${esc(item.produtoNome)}</h4><p class="entity-meta">Qtd: ${item.quantidade} x ${moneyBR(item.precoUnitario)} = ${moneyBR(item.subtotal)}</p></div><button class="btn-danger btn-small js-remove-carrinho" data-index="${i}" type="button">Remover</button></div></article>`; }).join(''); document.getElementById('venda-total').value=total.toFixed(2); lista.querySelectorAll('.js-remove-carrinho').forEach((b)=>b.addEventListener('click',()=>{ carrinho.splice(Number(b.dataset.index),1); renderCarrinho(); })); }
function resetVendaForm(){ const f=document.getElementById('venda-form'); if(f) f.reset(); document.getElementById('venda-id').value=''; document.getElementById('venda-total').value='0'; document.getElementById('venda-subtotal-item').value='0'; document.getElementById('venda-limite-box').textContent='Selecione um cliente'; document.getElementById('venda-alerta-credito').classList.add('hidden'); document.getElementById('venda-autorizacao-especial').checked=false; const cb=document.getElementById('venda-credito-cliente-box'); if(cb) cb.classList.add('hidden'); const tb=document.getElementById('venda-troco-box'); if(tb) tb.classList.add('hidden'); const vp=document.getElementById('venda-valor-pago'); if(vp) vp.value=''; carrinho=[]; renderCarrinho(); setTodayIfEmpty('venda-data'); }

async function salvarVenda(event){
  event.preventDefault();
  if(isProcessing) return; isProcessing=true;
  try{
    const clienteId=Number(document.getElementById('venda-cliente-id').value);
    const data=document.getElementById('venda-data').value;
    const formaPagamento=document.getElementById('venda-forma-pagamento').value;
    const total=Number(document.getElementById('venda-total').value||0);
    if(!clienteId||!data||!formaPagamento||total<=0||!carrinho.length) { isProcessing=false; return alert('Preencha todos os campos e adicione itens ao carrinho.'); }
    const cliente=await reqToPromise(getStore('clientes').get(clienteId));
    if(!cliente){ isProcessing=false; return alert('Cliente não encontrado.'); }
    const isPrazo = formaPagamento==='Prazo';

    /* === Valor pago e crédito === */
    const valorPagoInput = Number(document.getElementById('venda-valor-pago')?.value||0);
    const limiteReg=await reqToPromise(getStore('limites_credito').get(clienteId));
    const saldoDevedorAtual=Number(limiteReg?.saldoDevedor||0);
    const saldoCreditoAtual=Number(limiteReg?.saldoCredito||0);

    /* Valor efetivamente recebido = total da venda (para gaveta) */
    let valorEntradaCaixa = total;
    let novoCreditoGerado = 0;
    let creditoUsado = 0;

    if(!isPrazo){
      if(valorPagoInput > 0 && valorPagoInput > total){
        /* Cliente pagou mais: gera crédito */
        novoCreditoGerado = valorPagoInput - total;
        valorEntradaCaixa = valorPagoInput; /* entra o valor real pago */
      } else if(valorPagoInput > 0 && valorPagoInput < total){
        /* Pagou menos: usa crédito existente para completar, se houver */
        const diferenca = total - valorPagoInput;
        if(saldoCreditoAtual >= diferenca){
          creditoUsado = diferenca;
          valorEntradaCaixa = valorPagoInput;
        }
        /* se não houver crédito suficiente, usa total normal */
      }
    }

    /* === Gaveta de destino === */
    let gaveta = formaPagamento;

    const produtos=[];
    for(const item of carrinho){
      const p=await reqToPromise(getStore('produtos').get(item.produtoId));
      produtos.push(p);
    }

    /* === Transação de escrita === */
    const storesList=['vendas','produtos','movimentos_estoque','financeiro_lancamentos','limites_credito'];
    const tx=db.transaction(storesList,'readwrite');
    const vendaId=idGen();
    const vendaObj={
      id:vendaId, data, clienteId, clienteNome:cliente.nome, itens:[...carrinho], total,
      formaPagamento, gaveta,
      statusPagamento: isPrazo ? 'Em Aberto' : 'Recebido',
      saldoDevedor: isPrazo ? total : 0,
      valorRecebido: isPrazo ? 0 : total,
      valorPago: valorPagoInput||total,
      creditoGerado: novoCreditoGerado,
      creditoUsado,
      updatedAt:new Date().toISOString()
    };
    tx.objectStore('vendas').put(vendaObj);

    /* Baixa de estoque */
    carrinho.forEach((item,i)=>{
      const prod=produtos[i];
      if(prod){
        const novoEstoque=currentStock(prod)-item.quantidade;
        tx.objectStore('produtos').put({...prod, estoqueAtual:novoEstoque, updatedAt:new Date().toISOString()});
        tx.objectStore('movimentos_estoque').put({id:idGen(),tipo:'saida',itemTipo:'produto',itemId:prod.id,itemNome:prod.nome,quantidade:item.quantidade,data,origem:'venda',referenciaId:vendaId,updatedAt:new Date().toISOString()});
      }
    });

    /* Financeiro: entrada no caixa se à vista */
    if(!isPrazo){
      tx.objectStore('financeiro_lancamentos').put({
        id:idGen(), data, tipo:'entrada', valor:valorEntradaCaixa,
        descricao:`Venda: ${cliente.nome}${novoCreditoGerado>0?' (incl. crédito gerado)':''}${creditoUsado>0?' (crédito utilizado)':''}`,
        formaPagamento, gaveta,
        origem:'venda', referenciaId:vendaId, updatedAt:new Date().toISOString()
      });
    }

    /* Limites de crédito: aplicar saldo líquido - crédito abate dívida automaticamente */
    let novoSaldoCredito = saldoCreditoAtual + novoCreditoGerado - creditoUsado;
    let novoSaldoDevedor = saldoDevedorAtual + (isPrazo ? total : 0);
    /* Abatimento automático: se há crédito e dívida, compensar */
    if(novoSaldoCredito > 0 && novoSaldoDevedor > 0){
      const abatimento = Math.min(novoSaldoCredito, novoSaldoDevedor);
      novoSaldoCredito -= abatimento;
      novoSaldoDevedor -= abatimento;
    }
    novoSaldoCredito = Math.max(0, novoSaldoCredito);
    novoSaldoDevedor = Math.max(0, novoSaldoDevedor);
    if(isPrazo || novoCreditoGerado > 0 || creditoUsado > 0){
      tx.objectStore('limites_credito').put({
        id:clienteId, clienteId, clienteNome:cliente.nome,
        limite:Number(cliente.limiteCredito||0),
        saldoDevedor: novoSaldoDevedor,
        saldoCredito: novoSaldoCredito,
        updatedAt:new Date().toISOString()
      });
    }

    await txToPromise(tx);

    /* v2.9: Snapshot silencioso (caixa preta) */
    if(typeof BackupManager !== 'undefined') BackupManager.salvarSnapshot(db, 'venda_finalizada').catch(function(e){ console.error('[Snapshot] Erro após venda:', e); });

    /* Cupom de venda */
    exibirModalCupom(vendaObj);

    /* Notificação Telegram */
    const itensLinhas = carrinho.map(item => `  ${item.quantidade}x ${item.produtoNome} — ${moneyBR(item.precoUnitario)} (Total: ${moneyBR(item.quantidade * item.precoUnitario)})`).join('\n');
    let telegramExtra = '';
    if(novoCreditoGerado>0) telegramExtra += `\n💰 Crédito Gerado: ${moneyBR(novoCreditoGerado)}`;
    if(creditoUsado>0) telegramExtra += `\n💰 Crédito Usado: ${moneyBR(creditoUsado)}`;
    await enviarNotificacaoTelegram(`💰 Venda realizada: ${cliente.nome}\n🛒 Itens:\n${itensLinhas}\n💵 Total Geral: ${moneyBR(total)}\n💳 Pagamento: ${formaPagamento} | Gaveta: ${gaveta}${telegramExtra}`);

    /* Refresh */
    await atualizarResumoFinanceiro(); await renderFinanceiro(); await renderVendas();
    await renderClientesDevedores(); await carregarProdutosVenda(); await renderEstoqueGeral();
    resetVendaForm();
  }catch(e){ console.error('Erro ao salvar venda:', e); alert('Erro ao salvar venda: '+e.message); }
  finally{ isProcessing=false; }
}

async function renderVendas(){
  const items=(await fetchAllSorted('vendas','data',true)).slice(0,10);
  renderEntityList('vendas-lista','vendas-total',items,'Nenhuma venda registrada.',
    (x)=>`<article class="entity-item"><div class="row-head"><div><h4 class="entity-name">${esc(x.clienteNome)}</h4><p class="entity-meta">Data: ${formatDateBR(x.data)}<br>Total: ${moneyBR(x.total)} | ${x.formaPagamento}<br>Status: ${x.statusPagamento}</p></div><button class="btn-small js-view-venda" data-id="${x.id}" type="button">Ver Cupom</button></div></article>`,
    (list)=>{ list.querySelectorAll('.js-view-venda').forEach((b)=>b.addEventListener('click',async()=>{
      const v=await reqToPromise(getStore('vendas').get(Number(b.dataset.id)));
      if(!v) return;
      let html=`<strong>Cupom #${v.id}</strong><br>Data: ${formatDateBR(v.data)}<br>Cliente: ${esc(v.clienteNome)}<br>Pagamento: ${v.formaPagamento}<br><br>`;
      (v.itens||[]).forEach((it)=>{ html+=`${esc(it.produtoNome)} x ${it.quantidade} = ${moneyBR(it.subtotal)}<br>`; });
      html+=`<br><strong>TOTAL: ${moneyBR(v.total)}</strong>`;
      document.getElementById('venda-detalhe').innerHTML=html;
    })); }
  );
}

/* Cupom de venda + WhatsApp */
function gerarCupomTexto(venda){
  let cupom=`🧾 CUPOM DE VENDA\n━━━━━━━━━━━━━━━━━━\n`;
  cupom+=`Data: ${formatDateBR(venda.data)}\nCliente: ${venda.clienteNome}\n━━━━━━━━━━━━━━━━━━\n`;
  (venda.itens||[]).forEach((it)=>{ cupom+=`${it.produtoNome}\n  ${it.quantidade} x ${moneyBR(it.precoUnitario)} = ${moneyBR(it.subtotal)}\n`; });
  cupom+=`━━━━━━━━━━━━━━━━━━\nTOTAL: ${moneyBR(venda.total)}\nPagamento: ${venda.formaPagamento}\n━━━━━━━━━━━━━━━━━━\nIndAguaLirios v1.0.0`;
  return cupom;
}
function exibirModalCupom(venda){
  const cupomTexto=gerarCupomTexto(venda);
  const modal=document.createElement('div');
  modal.style.cssText='position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.5);display:flex;align-items:center;justify-content:center;z-index:9999;';
  modal.innerHTML=`<div style="background:white;padding:24px;border-radius:16px;max-width:420px;width:90%;max-height:80vh;overflow-y:auto;"><pre style="white-space:pre-wrap;font-size:0.9rem;">${esc(cupomTexto)}</pre><div style="display:flex;gap:10px;margin-top:16px;"><button id="btn-cupom-whatsapp" class="btn-primary" style="flex:1;">Enviar WhatsApp</button><button id="btn-cupom-fechar" class="btn-secondary" style="flex:1;">Fechar</button></div></div>`;
  document.body.appendChild(modal);
  document.getElementById('btn-cupom-fechar').addEventListener('click',()=>modal.remove());
  document.getElementById('btn-cupom-whatsapp').addEventListener('click',()=>{ window.open(`https://wa.me/?text=${encodeURIComponent(cupomTexto)}`,'_blank'); });
}

/* ========== COMPRAS — COM CONTAS A PAGAR ========== */
async function carregarFornecedoresCompra(){ const sel=document.getElementById('compra-fornecedor-id'); if(!sel) return; const items=await fetchAllSorted('fornecedores'); sel.innerHTML='<option value="">Selecione</option>'; items.forEach((f)=>{ const o=document.createElement('option'); o.value=String(f.id); o.textContent=f.nome; sel.appendChild(o); }); }
async function carregarItensCompra(){ const sel=document.getElementById('compra-item-id'); if(!sel) return; const tipo=document.getElementById('compra-item-tipo').value; let items=[]; if(tipo==='produto') items=await fetchAllSorted('produtos'); else if(tipo==='insumo') items=await fetchAllSorted('insumos'); sel.innerHTML='<option value="">Selecione</option>'; items.forEach((x)=>{ const o=document.createElement('option'); o.value=String(x.id); o.textContent=x.nome; sel.appendChild(o); }); }
function atualizarTotalCompra(){ const qtd=Number(document.getElementById('compra-quantidade').value||0); const preco=Number(document.getElementById('compra-preco-unitario').value||0); document.getElementById('compra-total').value=(qtd*preco).toFixed(2); }
function resetCompraForm(){ const f=document.getElementById('compra-form'); if(f) f.reset(); document.getElementById('compra-id').value=''; document.getElementById('compra-total').value='0'; const vcto=document.getElementById('compra-data-vencimento'); if(vcto) vcto.closest('.field').style.display='none'; setTodayIfEmpty('compra-data'); }

async function salvarCompra(event){
  event.preventDefault();
  const data=document.getElementById('compra-data').value;
  const fornecedorId=Number(document.getElementById('compra-fornecedor-id').value);
  const itemTipo=document.getElementById('compra-item-tipo').value;
  const itemId=Number(document.getElementById('compra-item-id').value);
  const quantidade=Number(document.getElementById('compra-quantidade').value||0);
  const precoUnitario=Number(document.getElementById('compra-preco-unitario').value||0);
  const total=Number(document.getElementById('compra-total').value||0);
  const formaPagamento=document.getElementById('compra-forma-pagamento').value;
  if(!data||!fornecedorId||!itemTipo||!itemId||quantidade<=0||precoUnitario<=0||!formaPagamento) return alert('Preencha todos os campos.');

  /* Pré-leitura */
  const fornecedor=await reqToPromise(getStore('fornecedores').get(fornecedorId));
  const storeName=itemTipo==='produto'?'produtos':'insumos';
  const item=await reqToPromise(getStore(storeName).get(itemId));
  if(!fornecedor||!item) return alert('Fornecedor ou item não encontrado.');

  const isPrazo = formaPagamento==='Prazo';
  const dataVencimento = isPrazo ? (document.getElementById('compra-data-vencimento')?.value || '') : '';

  /* Transação */
  const stores=['compras',storeName,'movimentos_estoque','financeiro_lancamentos','contas_pagar'];
  const tx=db.transaction(stores,'readwrite');
  const compraId=idGen();
  const compraObj={
    id:compraId, data, fornecedorId, fornecedorNome:fornecedor.nome,
    itemTipo, itemId, itemNome:item.nome, quantidade, precoUnitario, total,
    formaPagamento, dataVencimento,
    updatedAt:new Date().toISOString()
  };
  tx.objectStore('compras').put(compraObj);

  /* Entrada de estoque */
  const novoEstoque=currentStock(item)+quantidade;
  tx.objectStore(storeName).put({...item, estoqueAtual:novoEstoque, updatedAt:new Date().toISOString()});
  tx.objectStore('movimentos_estoque').put({id:idGen(),tipo:'entrada',itemTipo,itemId:item.id,itemNome:item.nome,quantidade,data,origem:'compra',referenciaId:compraId,updatedAt:new Date().toISOString()});

  /* Financeiro: saída se à vista */
  if(!isPrazo){
    tx.objectStore('financeiro_lancamentos').put({
      id:idGen(), data, tipo:'saida', valor:total,
      descricao:`Compra: ${item.nome} (${fornecedor.nome})`, formaPagamento, gaveta:formaPagamento,
      origem:'compra', referenciaId:compraId, updatedAt:new Date().toISOString()
    });
  }

  /* Contas a pagar: se prazo */
  if(isPrazo){
    tx.objectStore('contas_pagar').put({
      id:idGen(), fornecedorId, fornecedorNome:fornecedor.nome,
      descricao:item.nome, valor:total, valorPago:0, saldoRestante:total,
      dataVencimento, dataCompra:data, compraId,
      status:'Em Aberto', updatedAt:new Date().toISOString()
    });
  }

  await txToPromise(tx);
  await enviarNotificacaoTelegram(`🛒 Compra registrada: ${item.nome} | Fornecedor: ${fornecedor.nome} | Total: ${moneyBR(total)} | Pagamento: ${formaPagamento}`);
  await atualizarResumoFinanceiro(); await renderFinanceiro(); await renderCompras();
  await renderEstoqueGeral(); await renderContasAPagar();
  if(itemTipo==='produto'){ await renderProdutos(); await carregarProdutosVenda(); }
  else { await renderInsumos(); }
  resetCompraForm();
}

async function renderCompras(){
  const items=await fetchAllSorted('compras','data',true);
  renderEntityList('compras-lista','compras-total',items,'Nenhuma compra registrada.',
    (x)=>`<article class="entity-item"><div><h4 class="entity-name">${esc(x.itemNome)}</h4><p class="entity-meta">Fornecedor: ${esc(x.fornecedorNome)}<br>Data: ${formatDateBR(x.data)} | Qtd: ${x.quantidade} x ${moneyBR(x.precoUnitario)}<br>Total: ${moneyBR(x.total)} | ${x.formaPagamento}</p></div></article>`, null
  );
}

/* ========== PRODUÇÃO ========== */
async function carregarProdutoSelect(){ const sel=document.getElementById('producao-produto-id'); if(!sel) return; const items=await fetchAllSorted('produtos'); sel.innerHTML='<option value="">Selecione</option>'; items.forEach((p)=>{ const o=document.createElement('option'); o.value=String(p.id); o.textContent=`${p.nome} (Estoque: ${currentStock(p)})`; sel.appendChild(o); }); }
async function atualizarPreviewProducao(){ const prodId=Number(document.getElementById('producao-produto-id').value); const qtd=Number(document.getElementById('producao-quantidade').value||0); const preview=document.getElementById('producao-preview'); if(!prodId||qtd<=0){ preview.value=''; return; } const prod=await reqToPromise(getStore('produtos').get(prodId)); if(!prod||!prod.receita||!prod.receita.length){ preview.value='Produto sem ficha técnica.'; return; } const insumos=await fetchAllSorted('insumos'); const mapa=new Map(insumos.map(i=>[i.id, i])); let txt='Consumo previsto:\n'; prod.receita.forEach((r)=>{ const ins=mapa.get(r.insumoId); const consumo=r.quantidade*qtd; txt+=`• ${ins?ins.nome:'Insumo removido'}: ${consumo} (Estoque: ${ins?currentStock(ins):0})\n`; }); preview.value=txt; }
function resetProducaoForm(){ const f=document.getElementById('producao-form'); if(f) f.reset(); document.getElementById('producao-preview').value=''; setTodayIfEmpty('producao-data'); }
async function refreshProducaoMetricas(){ const prods=await fetchAllSorted('produtos'); const ins=await fetchAllSorted('insumos'); const movs=await fetchAllSorted('movimentos_estoque'); const procs=await fetchAllSorted('producoes'); const el1=document.getElementById('metric-produtos'); if(el1) el1.textContent=prods.length; const el2=document.getElementById('metric-insumos'); if(el2) el2.textContent=ins.length; const el3=document.getElementById('metric-movimentos'); if(el3) el3.textContent=movs.length; const el4=document.getElementById('metric-producoes'); if(el4) el4.textContent=procs.length; }
async function registrarProducao(event){
  event.preventDefault();
  const data=document.getElementById('producao-data').value;
  const prodId=Number(document.getElementById('producao-produto-id').value);
  const qtd=Number(document.getElementById('producao-quantidade').value||0);
  if(!data||!prodId||qtd<=0) return alert('Preencha todos os campos.');
  const prod=await reqToPromise(getStore('produtos').get(prodId));
  if(!prod) return alert('Produto não encontrado.');
  const insumos=await fetchAllSorted('insumos');
  const mapaIns=new Map(insumos.map(i=>[i.id, i]));

  const stores=['producoes','produtos','insumos','movimentos_estoque'];
  const tx=db.transaction(stores,'readwrite');
  const producaoId=idGen();
  tx.objectStore('producoes').put({id:producaoId,data,produtoId:prodId,produtoNome:prod.nome,quantidade:qtd,updatedAt:new Date().toISOString()});

  /* Entrada de estoque do produto */
  const novoEstoqueProd=currentStock(prod)+qtd;
  tx.objectStore('produtos').put({...prod,estoqueAtual:novoEstoqueProd,updatedAt:new Date().toISOString()});
  tx.objectStore('movimentos_estoque').put({id:idGen(),tipo:'entrada',itemTipo:'produto',itemId:prod.id,itemNome:prod.nome,quantidade:qtd,data,origem:'producao',referenciaId:producaoId,updatedAt:new Date().toISOString()});

  /* Baixa de insumos */
  (prod.receita||[]).forEach((r)=>{
    const ins=mapaIns.get(r.insumoId);
    if(ins){
      const consumo=r.quantidade*qtd;
      const novoEstoqueIns=currentStock(ins)-consumo;
      tx.objectStore('insumos').put({...ins,estoqueAtual:novoEstoqueIns,updatedAt:new Date().toISOString()});
      tx.objectStore('movimentos_estoque').put({id:idGen(),tipo:'saida',itemTipo:'insumo',itemId:ins.id,itemNome:ins.nome,quantidade:consumo,data,origem:'producao',referenciaId:producaoId,updatedAt:new Date().toISOString()});
    }
  });

  await txToPromise(tx);

  /* v2.9: Snapshot silencioso (caixa preta) */
  if(typeof BackupManager !== 'undefined') BackupManager.salvarSnapshot(db, 'producao_registrada').catch(function(e){ console.error('[Snapshot] Erro após produção:', e); });

  await enviarNotificacaoTelegram(`🏭 Produção registrada: ${prod.nome} | Qtd: ${qtd}`);
  resetProducaoForm(); await renderProducoes(); await renderProdutos(); await renderInsumos();
  await carregarProdutoSelect(); await carregarProdutosVenda(); await refreshProducaoMetricas();
  await renderEstoqueGeral(); await renderMovimentosEstoque();
}
async function renderProducoes(){ const items=await fetchAllSorted('producoes','data',true); renderEntityList('producoes-lista','producoes-total',items,'Nenhuma produção registrada.', (x)=>`<article class="entity-item"><div><h4 class="entity-name">${esc(x.produtoNome)}</h4><p class="entity-meta">Data: ${formatDateBR(x.data)} | Quantidade: ${x.quantidade}</p></div></article>`, null); }

/* ========== ESTOQUE ========== */
async function renderEstoqueGeral(){
  const produtos=await fetchAllSorted('produtos');
  const insumos=await fetchAllSorted('insumos');
  const tbodyProd=document.getElementById('estoque-produtos-lista');
  const tbodyIns=document.getElementById('estoque-insumos-lista');
  const totalProd=document.getElementById('estoque-produtos-total');
  const totalIns=document.getElementById('estoque-insumos-total');
  if(totalProd) totalProd.textContent=`${produtos.length} produtos`;
  if(totalIns) totalIns.textContent=`${insumos.length} insumos`;
  if(tbodyProd){
    tbodyProd.innerHTML=produtos.map((p)=>{
      const est=currentStock(p);
      const icon=est===0?'🔴':est<=5?'🟡':'🟢';
      const cls=est===0?'estoque-alerta':est<=5?'estoque-baixo':'';
      return `<tr class="${cls}"><td class="status-icon">${icon}</td><td>${esc(p.nome)}</td><td style="text-align:center">${est}</td><td style="text-align:center">${moneyBR(p.precoVenda||0)}</td><td style="text-align:center"><button class="btn-small js-ajuste-estoque" data-tipo="produto" data-id="${p.id}" type="button">Ajustar</button></td></tr>`;
    }).join('');
    tbodyProd.querySelectorAll('.js-ajuste-estoque').forEach((b)=>b.addEventListener('click',()=>abrirModalAjusteEstoque(b.dataset.tipo, Number(b.dataset.id))));
  }
  if(tbodyIns){
    tbodyIns.innerHTML=insumos.map((ins)=>{
      const est=currentStock(ins);
      const icon=est===0?'🔴':est<=5?'🟡':'🟢';
      const cls=est===0?'estoque-alerta':est<=5?'estoque-baixo':'';
      return `<tr class="${cls}"><td class="status-icon">${icon}</td><td>${esc(ins.nome)}</td><td style="text-align:center">${est}</td><td style="text-align:center">-</td></tr>`;
    }).join('');
  }
}
async function renderMovimentosEstoque(){
  const filtro=document.getElementById('filtro-movimento-tipo')?.value||'todos';
  let items=await fetchAllSorted('movimentos_estoque','data',true);
  if(filtro!=='todos') items=items.filter(m=>m.tipo===filtro||m.origem===filtro);
  const el=document.getElementById('estoque-movimentos-total'); if(el) el.textContent=`${items.length} registros`;
  renderEntityList('estoque-movimentos-lista','estoque-movimentos-total',items,'Nenhuma movimentação registrada.',
    (x)=>`<article class="entity-item"><div><h4 class="entity-name">${x.tipo==='entrada'?'📥':'📤'} ${esc(x.itemNome)}</h4><p class="entity-meta">Tipo: ${x.tipo} | Origem: ${x.origem}<br>Qtd: ${x.quantidade} | Data: ${formatDateBR(x.data)}</p></div></article>`, null);
}
function abrirModalAjusteEstoque(tipo, id){
  const modal=document.createElement('div');
  modal.style.cssText='position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.5);display:flex;align-items:center;justify-content:center;z-index:9999;';
  modal.innerHTML=`<div style="background:white;padding:24px;border-radius:16px;max-width:400px;width:90%;"><h3>Ajustar Estoque</h3><div class="field"><label>Novo Estoque</label><input type="number" id="modal-novo-estoque" min="0" step="0.01" /></div><div style="display:flex;gap:10px;"><button id="btn-cancelar-ajuste" class="btn-secondary" style="flex:1;">Cancelar</button><button id="btn-confirmar-ajuste" class="btn-primary" style="flex:1;">Confirmar</button></div></div>`;
  document.body.appendChild(modal);
  document.getElementById('btn-cancelar-ajuste').addEventListener('click',()=>modal.remove());
  document.getElementById('btn-confirmar-ajuste').addEventListener('click',async()=>{
    const novoEstoque=Number(document.getElementById('modal-novo-estoque').value||0);
    const storeName=tipo==='produto'?'produtos':'insumos';
    const item=await reqToPromise(getStore(storeName).get(id));
    if(!item) return;
    const tx=db.transaction([storeName,'movimentos_estoque'],'readwrite');
    const diff=novoEstoque-currentStock(item);
    tx.objectStore(storeName).put({...item,estoqueAtual:novoEstoque,updatedAt:new Date().toISOString()});
    tx.objectStore('movimentos_estoque').put({id:idGen(),tipo:diff>=0?'entrada':'saida',itemTipo:tipo,itemId:item.id,itemNome:item.nome,quantidade:Math.abs(diff),data:new Date().toISOString().slice(0,10),origem:'ajuste_manual',updatedAt:new Date().toISOString()});
    await txToPromise(tx);
    modal.remove();
    await renderEstoqueGeral(); await renderMovimentosEstoque();
    if(tipo==='produto'){ await renderProdutos(); await carregarProdutosVenda(); }
    else { await renderInsumos(); }
  });
}

/* ========== FINANCEIRO — 4 GAVETAS ========== */
async function atualizarResumoFinanceiro(){
  const lancamentos=await reqToPromise(getStore('financeiro_lancamentos').getAll());
  let totalEntradas=0, totalSaidas=0;
  let gavetaDinheiro=0, gavetaPix=0, gavetaTesoureiro=0;
  lancamentos.forEach((l)=>{
    const v=Number(l.valor||0);
    const gaveta=l.gaveta||l.formaPagamento||'Dinheiro';
    /* Transferencias internas afetam saldo de gaveta mas NAO contam como receita/despesa real */
    if(l.tipo==='entrada'){
      if(gaveta==='Dinheiro') gavetaDinheiro+=v;
      else if(gaveta==='Pix') gavetaPix+=v;
      else if(gaveta==='Tesoureiro') gavetaTesoureiro+=v;
      if(l.origem!=='transferencia') totalEntradas+=v;
    } else {
      if(gaveta==='Dinheiro') gavetaDinheiro-=v;
      else if(gaveta==='Pix') gavetaPix-=v;
      else if(gaveta==='Tesoureiro') gavetaTesoureiro-=v;
      if(l.origem!=='transferencia') totalSaidas+=v;
    }
  });
  const saldo=totalEntradas-totalSaidas;
  const elSaldo=document.getElementById('financeiro-saldo'); if(elSaldo) elSaldo.textContent=moneyBR(saldo);
  const elEnt=document.getElementById('financeiro-entradas'); if(elEnt) elEnt.textContent=moneyBR(totalEntradas);
  const elSai=document.getElementById('financeiro-saidas'); if(elSai) elSai.textContent=moneyBR(totalSaidas);
  /* Gavetas */
  const elGDin=document.getElementById('gaveta-dinheiro'); if(elGDin) elGDin.textContent=moneyBR(gavetaDinheiro);
  const elGPix=document.getElementById('gaveta-pix'); if(elGPix) elGPix.textContent=moneyBR(gavetaPix);
  const elGTes=document.getElementById('gaveta-tesoureiro'); if(elGTes) elGTes.textContent=moneyBR(gavetaTesoureiro);
  const elGTotal=document.getElementById('gaveta-total'); if(elGTotal) elGTotal.textContent=moneyBR(gavetaDinheiro+gavetaPix+gavetaTesoureiro);
}

async function renderFinanceiro(){
  const items=(await fetchAllSorted('financeiro_lancamentos','data',true));
  renderEntityList('financeiro-lista','financeiro-total',items,'Nenhum lançamento registrado.',
    (x)=>{
      const isEntrada=x.tipo==='entrada';
      const cls=isEntrada?'entry-positive':'entry-negative';
      const sinal=isEntrada?'+':'-';
      const gaveta=x.gaveta||x.formaPagamento||'-';
      return `<article class="entity-item"><div><h4 class="entity-name ${cls}">${sinal} ${moneyBR(x.valor)}</h4><p class="entity-meta">${esc(x.descricao)}<br>Data: ${formatDateBR(x.data)} | ${x.formaPagamento||'-'} | Gaveta: ${gaveta}<br>Origem: ${x.origem||'-'}</p></div></article>`;
    }, null
  );
}

/* ========== LANÇAMENTO DE CUSTO ========== */
async function carregarTiposCustosFinanceiro(){ const sel=document.getElementById('financeiro-tipo-custo-id'); if(!sel) return; try{ if(!db || !db.objectStoreNames.length){ await initDB(); } const items=await fetchAllSorted('tipos_custos'); sel.innerHTML='<option value="">Selecione</option>'; items.forEach((t)=>{ const o=document.createElement('option'); o.value=String(t.id); o.textContent=t.nome; sel.appendChild(o); }); }catch(e){ console.error('Erro ao carregar tipos de custo:',e); sel.innerHTML='<option value="">Erro ao carregar</option>'; } }
function resetFinanceiroForm(){ const f=document.getElementById('financeiro-form'); if(f) f.reset(); document.getElementById('financeiro-id').value=''; document.getElementById('financeiro-valor').value='0'; setTodayIfEmpty('financeiro-data'); }
function toggleFinanceiroGavetaVencimento(valor){
  const gavetaField = document.getElementById('financeiro-gaveta-field');
  const vencField = document.getElementById('financeiro-vencimento-field');
  const aviso = document.getElementById('financeiro-aprazo-aviso');
  if(!gavetaField || !vencField) return;
  if(valor==='APrazo'){
    gavetaField.style.display='none';
    vencField.style.display='';
    if(aviso) aviso.style.display='block';
  } else {
    gavetaField.style.display='';
    vencField.style.display='none';
    if(aviso) aviso.style.display='none';
  }
}

async function salvarLancamentoFinanceiro(event){
  event.preventDefault();
  const data=document.getElementById('financeiro-data').value;
  const tipoCustoId=Number(document.getElementById('financeiro-tipo-custo-id').value);
  const descricao=document.getElementById('financeiro-descricao').value.trim();
  const valor=Number(document.getElementById('financeiro-valor').value||0);
  const formaPag=document.getElementById('financeiro-forma-pagamento')?.value||'Dinheiro';
  const gavetaOrigem=document.getElementById('financeiro-gaveta-origem')?.value||'Dinheiro';
  const vencimento=document.getElementById('financeiro-vencimento')?.value||'';
  if(!data||!tipoCustoId||!descricao||valor<=0) return alert('Preencha todos os campos.');
  const tipoCusto=await reqToPromise(getStore('tipos_custos').get(tipoCustoId));
  const categoriaNome = tipoCusto ? tipoCusto.nome : '-';

  if(formaPag==='APrazo'){
    /* === A PRAZO: cria conta a pagar, sem tocar no caixa === */
    const tx=db.transaction('contas_pagar','readwrite');
    tx.objectStore('contas_pagar').put({
      id:idGen(), fornecedorId:0, fornecedorNome:categoriaNome,
      descricao, valor, valorPago:0, saldoRestante:valor,
      dataVencimento:vencimento||null, dataCompra:data,
      tipoCusto:categoriaNome, tipoCustoId, origem:'custo_aprazo',
      status:'Em Aberto', updatedAt:new Date().toISOString()
    });
    await txToPromise(tx);
    /* v2.9: Snapshot silencioso (caixa preta) */
    if(typeof BackupManager !== 'undefined') BackupManager.salvarSnapshot(db, 'custo_aprazo_lancado').catch(function(e){ console.error('[Snapshot] Erro após custo a prazo:', e); });
    await enviarNotificacaoTelegram(`📑 NOVO CUSTO A PRAZO REGISTRADO\n📂 Categoria: ${categoriaNome}\n📝 Descrição: ${descricao}\n💰 Valor: ${moneyBR(valor)}\n📌 Enviado automaticamente para o Contas a Pagar.`);
    resetFinanceiroForm();
    toggleFinanceiroGavetaVencimento('Dinheiro');
    await renderContasAPagar();
    alert('📄 Custo a prazo registrado! Acesse Contas a Pagar para realizar a baixa quando pagar.');
  } else {
    /* === À VISTA: comportamento original === */
    const tx=db.transaction('financeiro_lancamentos','readwrite');
    tx.objectStore('financeiro_lancamentos').put({
      id:idGen(), data, tipo:'saida', valor, descricao,
      tipoCusto:categoriaNome, tipoCustoId,
      formaPagamento:formaPag, gaveta:formaPag,
      origem:'custo_manual', updatedAt:new Date().toISOString()
    });
    await txToPromise(tx);
    /* v2.9: Snapshot silencioso (caixa preta) */
    if(typeof BackupManager !== 'undefined') BackupManager.salvarSnapshot(db, 'custo_manual_lancado').catch(function(e){ console.error('[Snapshot] Erro após custo manual:', e); });
    await enviarNotificacaoTelegram(`🔴 Custo lançado: ${descricao} | Valor: ${moneyBR(valor)} | Tipo: ${categoriaNome} | Gaveta: ${formaPag}`);
    resetFinanceiroForm();
    toggleFinanceiroGavetaVencimento('Dinheiro');
    await atualizarResumoFinanceiro(); await renderFinanceiro();
  }
}

/* ========== CLIENTES DEVEDORES + RECEBIMENTO FRACIONADO ========== */
/* ========== TOGGLE GAVETA/VENCIMENTO CUSTO v1.5 ========== */
function toggleCustoGavetaVencimento(valor){
  const gavetaField = document.getElementById('custo-gaveta-field');
  const vencField = document.getElementById('custo-vencimento-field');
  const aviso = document.getElementById('custo-aprazo-aviso');
  if(!gavetaField || !vencField) return;
  if(valor==='APrazo'){
    gavetaField.style.display='none';
    vencField.style.display='';
    if(aviso) aviso.style.display='block';
  } else {
    gavetaField.style.display='';
    vencField.style.display='none';
    if(aviso) aviso.style.display='none';
  }
}

/* ========== TEMPLATES DE COMUNICAÇÃO v1.3 ========== */
const TEMPLATES_KEY = 'indagualirios_templates_comunicacao';

function carregarTemplatesComunicacao(){
  try{
    const raw = localStorage.getItem(TEMPLATES_KEY);
    const tpls = raw ? JSON.parse(raw) : {};
    const fEl = document.getElementById('template-formal');
    const aEl = document.getElementById('template-amigavel');
    const iEl = document.getElementById('template-informativo');
    if(fEl) fEl.value = tpls.formal || '';
    if(aEl) aEl.value = tpls.amigavel || '';
    if(iEl) iEl.value = tpls.informativo || '';
  }catch(e){ console.warn('Erro ao carregar templates:', e); }
}

function salvarTemplatesComunicacao(){
  const fEl = document.getElementById('template-formal');
  const aEl = document.getElementById('template-amigavel');
  const iEl = document.getElementById('template-informativo');
  const tpls = {
    formal: fEl ? fEl.value : '',
    amigavel: aEl ? aEl.value : '',
    informativo: iEl ? iEl.value : ''
  };
  localStorage.setItem(TEMPLATES_KEY, JSON.stringify(tpls));
  const status = document.getElementById('templates-status');
  if(status){ status.textContent = '✅ Templates salvos com sucesso!'; status.style.color='#15803d'; setTimeout(()=>{ status.textContent=''; }, 3000); }
}

function getTemplates(){
  try{
    const raw = localStorage.getItem(TEMPLATES_KEY);
    return raw ? JSON.parse(raw) : {};
  }catch(e){ return {}; }
}

function aplicarTemplate(template, nome, valor, dataHoje){
  return (template || '')
    .replace(/\{nome_cliente\}/g, nome)
    .replace(/\{valor_debito\}/g, valor)
    .replace(/\{data_hoje\}/g, dataHoje);
}

async function renderClientesDevedores(){
  const limites=await reqToPromise(getStore('limites_credito').getAll());
  /* Calcular saldo líquido: crédito abate dívida automaticamente */
  const comSaldo = limites.map(l=>{
    const divida = Number(l.saldoDevedor||0);
    const credito = Number(l.saldoCredito||0);
    const saldoLiquido = credito - divida; /* positivo = cliente tem crédito líquido; negativo = cliente deve */
    return {...l, saldoLiquido};
  }).filter(l=>Math.abs(l.saldoLiquido)>0.009||Number(l.saldoDevedor||0)>0.009);
  /* Separar devedores (saldo líquido negativo) e adiantamentos (saldo líquido positivo) */
  const devedores = comSaldo.filter(l=>l.saldoLiquido < -0.009);
  const adiantamentos = comSaldo.filter(l=>l.saldoLiquido > 0.009);
  const el=document.getElementById('devedores-total'); if(el) el.textContent=`${devedores.length} devedores | ${adiantamentos.length} adiantamentos`;
  const lista=document.getElementById('devedores-lista');
  if(!lista) return;
  if(!comSaldo.length){ lista.innerHTML='<div class="empty-list">Nenhum cliente devedor ou com crédito.</div>'; return; }
  let html = '';
  if(devedores.length){
    html += `<div style="font-weight:700;color:#dc2626;padding:8px 0 4px;">📉 DEVEDORES (${devedores.length})</div>`;
    html += devedores.map(d=>{
      const cid = d.clienteId||d.id;
      const valorDevido = moneyBR(Math.abs(d.saldoLiquido));
      return `<article class="entity-item"><div class="row-head"><div><h4 class="entity-name">${esc(d.clienteNome)}</h4><p class="entity-meta" style="color:#dc2626;">Saldo Líquido: ${valorDevido} (deve à fábrica)</p></div></div><div class="devedores-acoes"><button class="btn-small js-ver-devedor" data-id="${cid}" type="button">💰 Receber</button><button class="btn-small js-whatsapp-formal" data-id="${cid}" type="button" style="background:#25d366;color:#fff;">🟢 Formal</button><button class="btn-small js-whatsapp-amigavel" data-id="${cid}" type="button" style="background:#128c7e;color:#fff;">🔵 Amigável</button><button class="btn-small js-whatsapp-informativo" data-id="${cid}" type="button" style="background:#0ea5e9;color:#fff;">📄 Informativo</button></div></article>`;
    }).join('');
  }
  if(adiantamentos.length){
    html += `<div style="font-weight:700;color:#7c3aed;padding:8px 0 4px;">💰 ADIANTAMENTOS / CRÉDITOS (${adiantamentos.length})</div>`;
    html += adiantamentos.map(d=>{
      const cid = d.clienteId||d.id;
      const valorCredito = moneyBR(d.saldoLiquido);
      return `<article class="entity-item" style="border-left:4px solid #7c3aed;"><div class="row-head"><div><h4 class="entity-name">${esc(d.clienteNome)}</h4><p class="entity-meta" style="color:#7c3aed;font-weight:600;">Crédito Líquido: ${valorCredito} (a fábrica deve ao cliente)</p></div></div></article>`;
    }).join('');
  }
  lista.innerHTML = html;
  lista.querySelectorAll('.js-ver-devedor').forEach((b)=>b.addEventListener('click',()=>abrirDetalheDevedor(Number(b.dataset.id))));
  lista.querySelectorAll('.js-whatsapp-formal').forEach((b)=>b.addEventListener('click',async()=>{ await enviarCobrancaWhatsApp(Number(b.dataset.id), 'formal'); }));
  lista.querySelectorAll('.js-whatsapp-amigavel').forEach((b)=>b.addEventListener('click',async()=>{ await enviarCobrancaWhatsApp(Number(b.dataset.id), 'amigavel'); }));
  lista.querySelectorAll('.js-whatsapp-informativo').forEach((b)=>b.addEventListener('click',async()=>{ await enviarCobrancaWhatsApp(Number(b.dataset.id), 'informativo'); }));
}

async function enviarCobrancaWhatsApp(clienteId, tipo){
  const cliente=await reqToPromise(getStore('clientes').get(clienteId));
  const reg=await reqToPromise(getStore('limites_credito').get(clienteId));
  if(!cliente || !reg) return alert('Cliente não encontrado.');
  const telefone=(cliente.telefone||'').replace(/\D/g,'');
  if(!telefone) return alert('Cliente sem telefone cadastrado. Cadastre o telefone primeiro.');
  const nome = cliente.nome;
  const valor = moneyBR(reg.saldoDevedor||0);
  const dataHoje = new Date().toLocaleDateString('pt-BR');
  const tpls = getTemplates();
  let templateBase = '';
  if(tipo==='formal'){
    templateBase = tpls.formal || `Prezado(a) ${nome}, informamos que consta em nosso sistema um débito no valor de ${valor}. Solicitamos a regularização do pagamento. Atenciosamente, IndÁgua Lírios.`;
  } else if(tipo==='amigavel'){
    templateBase = tpls.amigavel || `Olá ${nome}! Passando pra lembrar que você tem um saldo de ${valor} em aberto. Quando puder regularizar, ficaremos agradecidos! Abraço!`;
  } else {
    templateBase = tpls.informativo || `${nome}, segue atualização do seu saldo em ${dataHoje}: ${valor}.`;
  }
  const msg = aplicarTemplate(templateBase, nome, valor, dataHoje);
  const tel = telefone.startsWith('55') ? telefone : '55'+telefone;
  const url = `https://wa.me/${tel}?text=${encodeURIComponent(msg)}`;
  window.open(url,'_blank');
}
async function abrirDetalheDevedor(clienteId){
  const reg=await reqToPromise(getStore('limites_credito').get(clienteId));
  if(!reg) return;
  const vendas=await reqToPromise(getStore('vendas').getAll());
  const vendasAbertas=vendas.filter(v=>v.clienteId===clienteId && v.statusPagamento==='Em Aberto');
  const detalhe=document.getElementById('devedor-detalhe');
  if(!detalhe) return;
  const saldoDevedor=Number(reg.saldoDevedor||0);

  let html=`<h4>${esc(reg.clienteNome)}</h4><p>Dívida Total: <strong>${moneyBR(saldoDevedor)}</strong></p>`;
  html+=`<h5>Vendas em Aberto:</h5>`;
  vendasAbertas.forEach((v)=>{
    html+=`<div class="entity-item" style="margin-bottom:8px;"><p>${formatDateBR(v.data)} — ${moneyBR(v.total)} (Pago: ${moneyBR(v.valorRecebido||0)} | Restante: ${moneyBR(v.saldoDevedor||0)})</p></div>`;
  });

  html+=`<div style="margin-top:16px;padding:16px;background:#f9fafb;border-radius:14px;">`;
  html+=`<h5>Receber Pagamento (3 Partes)</h5>`;
  html+=`<p style="color:#6b7280;margin-bottom:12px;">Saldo devedor: <strong>${moneyBR(saldoDevedor)}</strong></p>`;
  html+=`<div class="form-grid two-columns">`;
  html+=`<div class="field"><label>Valor em Dinheiro (R$)</label><input type="number" id="recebimento-dinheiro" min="0" step="0.01" value="0" /></div>`;
  html+=`<div class="field"><label>Valor em Pix (R$)</label><input type="number" id="recebimento-pix" min="0" step="0.01" value="0" /></div>`;
  html+=`</div>`;
  html+=`<div style="margin-top:12px;padding:12px;background:#e0f2fe;border-radius:10px;"><strong>Restante no Vale:</strong> <span id="recebimento-restante-vale" style="font-size:1.1em;font-weight:bold;">${moneyBR(saldoDevedor)}</span></div>`;
  html+=`<button class="btn-primary" id="btn-confirmar-recebimento" type="button" style="margin-top:12px;">Confirmar Recebimento</button>`;
  html+=`</div>`;

  detalhe.innerHTML=html;

  /* Cálculo em tempo real do restante no vale */
  const inputDin=document.getElementById('recebimento-dinheiro');
  const inputPix=document.getElementById('recebimento-pix');
  const spanRestante=document.getElementById('recebimento-restante-vale');
  function atualizarRestanteVale(){
    const din=Number(inputDin.value||0);
    const pix=Number(inputPix.value||0);
    const restante=Math.max(0, saldoDevedor - din - pix);
    spanRestante.textContent=moneyBR(restante);
    spanRestante.style.color=restante>0?'#b91c1c':'#15803d';
  }
  inputDin.addEventListener('input', atualizarRestanteVale);
  inputPix.addEventListener('input', atualizarRestanteVale);

  document.getElementById('btn-confirmar-recebimento').addEventListener('click',()=>confirmarRecebimento(clienteId));
}

async function confirmarRecebimento(clienteId){
  const valorDinheiro=Number(document.getElementById('recebimento-dinheiro').value||0);
  const valorPix=Number(document.getElementById('recebimento-pix').value||0);
  const totalReceber=valorDinheiro+valorPix;
  if(totalReceber<=0) return alert('Informe pelo menos um valor (Dinheiro ou Pix) maior que zero.');

  /* Pré-leitura */
  const reg=await reqToPromise(getStore('limites_credito').get(clienteId));
  if(!reg) return alert('Registro de crédito não encontrado.');
  const saldoAtual=Number(reg.saldoDevedor||0);
  if(totalReceber>saldoAtual) return alert(`Valor total (${moneyBR(totalReceber)}) maior que a dívida (${moneyBR(saldoAtual)}).`);

  const vendas=await reqToPromise(getStore('vendas').getAll());
  const vendasAbertas=vendas.filter(v=>v.clienteId===clienteId && v.statusPagamento==='Em Aberto').sort((a,b)=>a.data.localeCompare(b.data));

  /* Calcular abatimento por venda (mais antiga primeiro) */
  let restante=totalReceber;
  const vendasAtualizadas=[];
  for(const v of vendasAbertas){
    if(restante<=0) break;
    const devedorVenda=Number(v.saldoDevedor||0);
    const abater=Math.min(restante, devedorVenda);
    const novoDevedor=devedorVenda-abater;
    const novoRecebido=Number(v.valorRecebido||0)+abater;
    vendasAtualizadas.push({
      ...v,
      saldoDevedor:novoDevedor,
      valorRecebido:novoRecebido,
      statusPagamento:novoDevedor<=0?'Recebido':'Em Aberto',
      updatedAt:new Date().toISOString()
    });
    restante-=abater;
  }

  const novoSaldoDevedor=saldoAtual-totalReceber;
  const restanteVale=novoSaldoDevedor;
  const hoje=new Date().toISOString().slice(0,10);

  /* Transação de escrita */
  const tx=db.transaction(['limites_credito','financeiro_lancamentos','vendas'],'readwrite');
  tx.objectStore('limites_credito').put({
    ...reg, saldoDevedor:novoSaldoDevedor, updatedAt:new Date().toISOString()
  });
  /* Lançar entrada na gaveta Dinheiro se valorDinheiro > 0 */
  if(valorDinheiro>0){
    tx.objectStore('financeiro_lancamentos').put({
      id:idGen(), data:hoje, tipo:'entrada', valor:valorDinheiro,
      descricao:`Recebimento (Dinheiro): ${reg.clienteNome}`,
      formaPagamento:'Dinheiro', gaveta:'Dinheiro',
      origem:'recebimento', updatedAt:new Date().toISOString()
    });
  }
  /* Lançar entrada na gaveta Pix se valorPix > 0 */
  if(valorPix>0){
    tx.objectStore('financeiro_lancamentos').put({
      id:idGen()+1, data:hoje, tipo:'entrada', valor:valorPix,
      descricao:`Recebimento (Pix): ${reg.clienteNome}`,
      formaPagamento:'Pix', gaveta:'Pix',
      origem:'recebimento', updatedAt:new Date().toISOString()
    });
  }
  vendasAtualizadas.forEach((v)=>tx.objectStore('vendas').put(v));
  await txToPromise(tx);

  await enviarNotificacaoTelegram(`💰 Recebimento parcial: ${reg.clienteNome} | Dinheiro: ${moneyBR(valorDinheiro)} | Pix: ${moneyBR(valorPix)} | Restante: ${moneyBR(restanteVale)}`);
  await atualizarResumoFinanceiro(); await renderFinanceiro();
  await renderClientesDevedores(); await renderVendas();
  document.getElementById('devedor-detalhe').innerHTML=`<div style="padding:16px;background:#d1fae5;border-radius:14px;text-align:center;"><strong>✅ Recebimento confirmado!</strong><br>Dinheiro: ${moneyBR(valorDinheiro)} | Pix: ${moneyBR(valorPix)}<br>Restante no Vale: ${moneyBR(restanteVale)}</div>`;
}

/* ========== ALERTA DE ESTOQUE MÍNIMO ========== */
async function verificarEstoqueMinimo(){
  const produtos=await fetchAllSorted('produtos');
  const insumos=await fetchAllSorted('insumos');
  const alertas=[];
  produtos.forEach((p)=>{
    const min=Number(p.estoqueMinimo||0);
    if(min>0 && currentStock(p)<=min){
      alertas.push(`${p.nome} (Produto): Estoque ${currentStock(p)} / M\u00edn ${min}`);
    }
  });
  insumos.forEach((ins)=>{
    const min=Number(ins.estoqueMinimo||0);
    if(min>0 && currentStock(ins)<=min){
      alertas.push(`${ins.nome} (Insumo): Estoque ${currentStock(ins)} / M\u00edn ${min}`);
    }
  });
  if(alertas.length>0){
    const msg=`\u26a0\ufe0f ALERTA DE ESTOQUE M\u00cdNIMO:\n${alertas.join('\n')}`;
    await enviarNotificacaoTelegram(msg);
  }
}
/* ========== TRANSFERÊNCIA ENTRE CONTAS ========== */
const CONTAS_TRANSFER={
  'Caixa Físico (Dinheiro)':'Dinheiro',
  'Caixa Digital (Pix/Cartão)':'Pix',
  'Tesouraria (Gaudencio)':'Tesoureiro'
};
const CONTAS_TRANSFER_LABELS={
  'Dinheiro':'Caixa Físico (Dinheiro)',
  'Pix':'Caixa Digital (Pix/Cartão)',
  'Tesoureiro':'Tesouraria (Gaudencio)'
};
async function transferirFundos(origem, destino, valor){
  if(!origem || !destino || valor<=0) return alert('Preenchimento inválido.');
  if(origem===destino) return alert('Origem e destino devem ser diferentes.');
  const gavetaOrigem=CONTAS_TRANSFER[origem];
  const gavetaDestino=CONTAS_TRANSFER[destino];
  if(!gavetaOrigem || !gavetaDestino) return alert('Conta inválida.');
  const tx=db.transaction('financeiro_lancamentos','readwrite');
  const store=tx.objectStore('financeiro_lancamentos');
  const agora=new Date().toISOString();
  store.put({
    id:idGen(),
    data:agora.split('T')[0],
    tipo:'saida',
    valor:Number(valor),
    descricao:`Sangria para ${destino}`,
    formaPagamento:gavetaOrigem,
    gaveta:gavetaOrigem,
    origem:'transferencia',
    updatedAt:agora
  });
  store.put({
    id:idGen(),
    data:agora.split('T')[0],
    tipo:'entrada',
    valor:Number(valor),
    descricao:`Suprimento de ${origem}`,
    formaPagamento:gavetaDestino,
    gaveta:gavetaDestino,
    origem:'transferencia',
    updatedAt:agora
  });
  await txToPromise(tx);
  await atualizarResumoFinanceiro();
  await renderFinanceiro();
  await enviarNotificacaoTelegram(`💸 Transferência: ${origem} → ${destino} | Valor: ${moneyBR(Number(valor))}`);
  alert('Transferência realizada com sucesso!');
}
/* ========== FOLHA DE PAGAMENTO ========== */
async function mostrarHistoricoRapidoFolha(funcId){
  const historicoCont = document.getElementById('folha-historico-rapido');
  const historicoLista = document.getElementById('folha-historico-lista');
  if(!historicoCont || !historicoLista) return;
  const todos = await fetchAllSorted('folha_pagamento','data',true);
  const doFunc = todos.filter(p => p.funcionarioId === funcId).slice(0,3);
  if(!doFunc.length){ historicoCont.style.display='none'; return; }
  historicoLista.innerHTML = doFunc.map(p => `<div style="padding:4px 0;border-bottom:1px solid #e0f2fe;">${formatDateBR(p.data)} &mdash; <strong>${moneyBR(p.totalLiquido)}</strong> (Ref: ${p.mesReferencia||'-'}/${p.anoReferencia||'-'})</div>`).join('');
  historicoCont.style.display='block';
}

async function carregarFolhaFuncionarios(){ const items=await fetchAllSorted('funcionarios'); const lista=document.getElementById('folha-funcionarios-lista'); if(!lista) return; lista.innerHTML=items.map((f)=>`<article class="entity-item"><div class="row-head"><div><h4 class="entity-name">${esc(f.nome)}</h4><p class="entity-meta">Função: ${esc(f.funcao||'-')} | Salário: ${moneyBR(f.salarioBase||0)}</p></div><button class="btn-small js-selecionar-folha" data-id="${f.id}" type="button">Selecionar</button></div></article>`).join(''); lista.querySelectorAll('.js-selecionar-folha').forEach((b)=>b.addEventListener('click',async()=>{ const func=await reqToPromise(getStore('funcionarios').get(Number(b.dataset.id))); if(!func) return; document.getElementById('folha-funcionario-id').value=func.id; document.getElementById('folha-funcionario-nome').value=func.nome; const salBase=Number(func.salarioBase||0); document.getElementById('folha-salario-base').value=salBase; const vales=await fetchAllSorted('vale'); const valesPendentes=vales.filter(v=>v.funcionarioId===func.id && !v.liquidado); const totalVales=valesPendentes.reduce((s,v)=>s+Number(v.valor||0),0); document.getElementById('folha-vales-pendentes').value=totalVales.toFixed(2); /* v2.8: Faltas automáticas */ const mesRef=document.getElementById('folha-mes-referencia').value; const anoRef=document.getElementById('folha-ano-referencia').value; let qtdFaltas=0; let descontoFaltas=0; if(mesRef && anoRef){ qtdFaltas=await contarFaltasMes(func.id,mesRef,anoRef); descontoFaltas=calcularDescontoFaltas(salBase,qtdFaltas); } const elFaltasQtd=document.getElementById('folha-faltas-qtd'); const elFaltasDesc=document.getElementById('folha-faltas-desconto'); if(elFaltasQtd) elFaltasQtd.value=qtdFaltas; if(elFaltasDesc) elFaltasDesc.value=descontoFaltas.toFixed(2); document.getElementById('folha-descontos').value=(totalVales+descontoFaltas).toFixed(2); calcularFolhaTotal(); await mostrarHistoricoRapidoFolha(func.id); })); const totalEl=document.getElementById('folha-funcionarios-total'); if(totalEl) totalEl.textContent=`${items.length} itens`; }
function calcularFolhaTotal(){ const base=Number(document.getElementById('folha-salario-base').value||0); const adicionais=Number(document.getElementById('folha-adicionais').value||0); const descontos=Number(document.getElementById('folha-descontos').value||0); document.getElementById('folha-total').value=Math.max(0,base+adicionais-descontos).toFixed(2); }
function resetFolhaForm(){
  const agora=new Date();
  const mesAtual=String(agora.getMonth()+1).padStart(2,'0');
  const anoAtual=agora.getFullYear();
  document.getElementById('folha-funcionario-id').value='';
  document.getElementById('folha-funcionario-nome').value='';
  document.getElementById('folha-salario-base').value='0';
  document.getElementById('folha-adicionais').value='0';
  document.getElementById('folha-descontos').value='0';
  document.getElementById('folha-vales-pendentes').value='0';
  const elFaltasQtd=document.getElementById('folha-faltas-qtd'); if(elFaltasQtd) elFaltasQtd.value='0';
  const elFaltasDesc=document.getElementById('folha-faltas-desconto'); if(elFaltasDesc) elFaltasDesc.value='0';
  document.getElementById('folha-total').value='0';
  document.getElementById('folha-mes-referencia').value=mesAtual;
  document.getElementById('folha-ano-referencia').value=anoAtual;
  setTodayIfEmpty('folha-data-pagamento');
}
async function salvarPagamentoFolha(event){
  event.preventDefault();
  const funcId=Number(document.getElementById('folha-funcionario-id').value);
  const funcNome=document.getElementById('folha-funcionario-nome').value;
  const salarioBase=Number(document.getElementById('folha-salario-base').value||0);
  const adicionais=Number(document.getElementById('folha-adicionais').value||0);
  const descontos=Number(document.getElementById('folha-descontos').value||0);
  const totalLiquido=Number(document.getElementById('folha-total').value||0);
  /* v2.8: Faltas */
  const faltasQtd=Number((document.getElementById('folha-faltas-qtd')||{}).value||0);
  const faltasDesconto=Number((document.getElementById('folha-faltas-desconto')||{}).value||0);
  const data=document.getElementById('folha-data-pagamento').value;
  const mesReferencia=document.getElementById('folha-mes-referencia').value;
  const anoReferencia=document.getElementById('folha-ano-referencia').value;
  const gavetaOrigem=document.getElementById('folha-gaveta-origem')?.value||'Dinheiro';
  if(!funcId||!data||totalLiquido<=0||!mesReferencia||!anoReferencia) return alert('Preencha todos os campos.');

  /* === ALERTA DE DUPLICIDADE v1.3.2 === */
  const todosPagamentos = await fetchAllSorted('folha_pagamento','data',true);
  const duplicado = todosPagamentos.find(p => p.funcionarioId === funcId && p.data === data);
  if(duplicado){
    const continuar = confirm(`⚠️ Atenção: Já existe um pagamento lançado para este funcionário hoje (${moneyBR(duplicado.totalLiquido)}). Deseja continuar mesmo assim?`);
    if(!continuar) return;
  }

  /* Liquidar vales pendentes */
  const vales=await fetchAllSorted('vale');
  const valesPendentes=vales.filter(v=>v.funcionarioId===funcId && !v.liquidado);

  const stores=['folha_pagamento','financeiro_lancamentos','vale'];
  const tx=db.transaction(stores,'readwrite');
  tx.objectStore('folha_pagamento').put({id:idGen(),funcionarioId:funcId,funcionarioNome:funcNome,salarioBase,adicionais,descontos,totalLiquido,faltasQtd,faltasDesconto,data,mesReferencia,anoReferencia,gavetaOrigem,updatedAt:new Date().toISOString()});
  tx.objectStore('financeiro_lancamentos').put({id:idGen(),data,tipo:'saida',valor:totalLiquido,descricao:`Folha: ${funcNome}`,formaPagamento:gavetaOrigem,gaveta:gavetaOrigem,origem:'folha',updatedAt:new Date().toISOString()});
  valesPendentes.forEach((v)=>tx.objectStore('vale').put({...v,liquidado:true,updatedAt:new Date().toISOString()}));
  await txToPromise(tx);

  const mesNome=['','Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'][Number(mesReferencia)];
  await enviarNotificacaoTelegram(`💸 Folha paga: ${funcNome} | Valor líquido: ${moneyBR(totalLiquido)} | Data: ${formatDateBR(data)} | Ref: ${mesNome}/${anoReferencia} | Gaveta: ${gavetaOrigem}`);
  resetFolhaForm(); await renderFolhaPagamentos(); await atualizarResumoFinanceiro(); await renderFinanceiro();
}
async function renderFolhaPagamentos(){
  const items=await fetchAllSorted('folha_pagamento','data',true);
  const mesNomes=['','Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
  const lista = document.getElementById('folha-pagamentos-lista');
  if(!lista) return;
  if(!items.length){ lista.innerHTML='<div class="empty-list">Nenhum pagamento registrado.</div>'; return; }
  lista.innerHTML = items.map(x=>{
    const mesNome=mesNomes[Number(x.mesReferencia||'01')]||'';
    const refText=x.mesReferencia && x.anoReferencia ? ` | Ref: ${mesNome}/${x.anoReferencia}` : '';
    const fQ=Number(x.faltasQtd||0); const fD=Number(x.faltasDesconto||0);
    const faltasInfo=fQ>0?`<br><strong style="color:#b91c1c;">Faltas: ${fQ} | Desconto Faltas: ${moneyBR(fD)}</strong>`:'';
    return `<article class="entity-item"><div class="row-head"><div><h4 class="entity-name">${esc(x.funcionarioNome)}</h4><p class="entity-meta">Data: ${formatDateBR(x.data)}${refText}<br>Salário: ${moneyBR(x.salarioBase)} + Adicionais: ${moneyBR(x.adicionais)} - Descontos: ${moneyBR(x.descontos)}${faltasInfo}<br><strong>Total Pago: ${moneyBR(x.totalLiquido)}</strong></p></div><button class="btn-danger btn-small js-excluir-folha" data-id="${x.id}" data-valor="${x.totalLiquido}" data-gaveta="${x.gavetaOrigem||'Dinheiro'}" data-nome="${esc(x.funcionarioNome)}" data-data-original="${formatDateBR(x.data)}" type="button">🗑️ Excluir</button></div></article>`;
  }).join('');
  lista.querySelectorAll('.js-excluir-folha').forEach(b=>b.addEventListener('click',async()=>{
    const id = b.dataset.id;
    const valor = Number(b.dataset.valor||0);
    const gaveta = b.dataset.gaveta||'Dinheiro';
    const nome = b.dataset.nome;
    const ok = confirm(`🗑️ Confirma a exclusão do pagamento de ${nome} (${moneyBR(valor)})? O valor será estornado para a gaveta ${gaveta}.`);
    if(!ok) return;
    const tx = db.transaction(['folha_pagamento','financeiro_lancamentos'],'readwrite');
    tx.objectStore('folha_pagamento').delete(id);
    tx.objectStore('financeiro_lancamentos').put({id:idGen(),data:new Date().toISOString().slice(0,10),tipo:'entrada',valor,descricao:`Estorno Folha: ${nome}`,formaPagamento:gaveta,gaveta,origem:'estorno_folha',updatedAt:new Date().toISOString()});
    await txToPromise(tx);
    await renderFolhaPagamentos();
    await atualizarResumoFinanceiro();
    await renderFinanceiro();
    const horaExclusao = new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
    const dataOriginal = b.dataset.dataOriginal || '-';
    await enviarNotificacaoTelegram(`⚠️ ALERTA DE EXCLUSÃO - FOLHA\n👤 Funcionário: ${nome}\n💰 Valor Estornado: ${moneyBR(valor)}\n📂 Destino: ${gaveta}\n📅 Data Original: ${dataOriginal}\n🕒 Hora da Exclusão: ${horaExclusao}`);
    alert('✅ Lançamento excluído e valor estornado para o financeiro.');
  }));
}

/* ========== VALES ========== */
async function carregarFuncionariosVales(){ const sel=document.getElementById('vale-funcionario-id'); if(!sel) return; const items=await fetchAllSorted('funcionarios'); sel.innerHTML='<option value="">Selecione</option>'; items.forEach((f)=>{ const o=document.createElement('option'); o.value=String(f.id); o.textContent=f.nome; sel.appendChild(o); }); }
function resetValeForm(){ const f=document.getElementById('vale-form'); if(f) f.reset(); setTodayIfEmpty('vale-data'); }
async function registrarVale(event){
  event.preventDefault();
  const funcId=Number(document.getElementById('vale-funcionario-id').value);
  const valor=Number(document.getElementById('vale-valor').value||0);
  const data=document.getElementById('vale-data').value;
  const gavetaOrigem=document.getElementById('vale-gaveta-origem')?.value||'Dinheiro';
  if(!funcId||valor<=0||!data) return alert('Preencha todos os campos.');
  const func=await reqToPromise(getStore('funcionarios').get(funcId));
  if(!func) return;
  const tx=db.transaction(['vale','financeiro_lancamentos'],'readwrite');
  tx.objectStore('vale').put({id:idGen(),funcionarioId:funcId,funcionarioNome:func.nome,valor,data,liquidado:false,updatedAt:new Date().toISOString()});
  tx.objectStore('financeiro_lancamentos').put({id:idGen(),data,tipo:'saida',valor,descricao:`Vale: ${func.nome}`,formaPagamento:gavetaOrigem,gaveta:gavetaOrigem,origem:'vale',updatedAt:new Date().toISOString()});
  await txToPromise(tx);
  await enviarNotificacaoTelegram(`💵 Vale registrado: ${func.nome} | Valor: ${moneyBR(valor)} | Gaveta: ${gavetaOrigem}`);
  await atualizarResumoFinanceiro(); await renderFinanceiro(); resetValeForm(); await renderVales();
}
async function renderVales(){ const vales=await fetchAllSorted('vale','data',true); renderEntityList('vales-lista','vales-total',vales,'Nenhum vale registrado.', (x)=>`<article class="entity-item"><div><h4 class="entity-name">${esc(x.funcionarioNome)}</h4><p class="entity-meta">Data: ${formatDateBR(x.data)}<br>Valor: ${moneyBR(x.valor)}<br>Status: ${x.liquidado?'Liquidado':'Pendente'}</p></div></article>`, null); }

/* ========== CONTAS A PAGAR (TOTAL + PARCIAL) ========== */
async function renderContasAPagar(){
  const contas=await reqToPromise(getStore('contas_pagar').getAll());
  contas.sort((a,b)=>(a.dataVencimento||'').localeCompare(b.dataVencimento||''));
  const hoje=new Date().toISOString().slice(0,10);
  const lista=document.getElementById('contas-pagar-lista');
  const totalEl=document.getElementById('contas-pagar-total');
  if(totalEl) totalEl.textContent=`${contas.length} itens`;
  if(!lista) return;
  if(!contas.length){ lista.innerHTML='<div class="empty-list">Nenhuma conta a pagar.</div>'; return; }
  lista.innerHTML=contas.map((x)=>{
    const isPaga=x.status==='Paga';
    const status=isPaga?'✅':(x.dataVencimento&&x.dataVencimento<hoje?'🔴':'🟡');
    const saldoRestante=Number(x.saldoRestante??x.valor??0);
    const valorPago=Number(x.valorPago||0);
    return `<article class="entity-item"><div class="row-head"><div><h4 class="entity-name">${status} ${esc(x.fornecedorNome)}</h4><p class="entity-meta">${esc(x.descricao)}<br>Valor Total: ${moneyBR(x.valor)} | Pago: ${moneyBR(valorPago)} | Restante: ${moneyBR(saldoRestante)}<br>Vencimento: ${x.dataVencimento?formatDateBR(x.dataVencimento):'-'} | Status: ${x.status}</p></div>${!isPaga?`<div class="row-actions"><button class="btn-small js-pagar-total" data-id="${x.id}" type="button">Pagar Total</button><button class="btn-small js-pagar-parcial" data-id="${x.id}" type="button">Pagar Parcial</button></div>`:''}</div></article>`;
  }).join('');
  lista.querySelectorAll('.js-pagar-total').forEach((b)=>b.addEventListener('click',()=>abrirModalPagarConta(Number(b.dataset.id),'total')));
  lista.querySelectorAll('.js-pagar-parcial').forEach((b)=>b.addEventListener('click',()=>abrirModalPagarConta(Number(b.dataset.id),'parcial')));
}

async function abrirModalPagarConta(contaId, modo){
  const conta=await reqToPromise(getStore('contas_pagar').get(contaId));
  if(!conta) return;
  const saldoRestante=Number(conta.saldoRestante??conta.valor??0);
  const modal=document.createElement('div');
  modal.style.cssText='position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.5);display:flex;align-items:center;justify-content:center;z-index:9999;';
  modal.innerHTML=`<div style="background:white;padding:24px;border-radius:16px;max-width:420px;width:90%;"><h3>${modo==='total'?'Pagar Total':'Pagar Parcial'}</h3><p>${esc(conta.fornecedorNome)} — ${esc(conta.descricao)}<br>Restante: <strong>${moneyBR(saldoRestante)}</strong></p>${modo==='parcial'?`<div class="field"><label>Valor a Pagar</label><input type="number" id="modal-valor-parcial" min="0.01" step="0.01" max="${saldoRestante}" /></div>`:`<p>Valor: <strong>${moneyBR(saldoRestante)}</strong></p>`}<div class="field"><label>Gaveta de Origem</label><select id="modal-gaveta-pagar"><option value="Dinheiro">Gaveta Dinheiro</option><option value="Pix">Gaveta Pix</option><option value="Tesoureiro">Gaveta Tesoureiro</option></select></div><div style="display:flex;gap:10px;margin-top:16px;"><button id="btn-cancelar-pagar" class="btn-secondary" style="flex:1;">Cancelar</button><button id="btn-confirmar-pagar" class="btn-primary" style="flex:1;">Confirmar</button></div></div>`;
  document.body.appendChild(modal);
  document.getElementById('btn-cancelar-pagar').addEventListener('click',()=>modal.remove());
  document.getElementById('btn-confirmar-pagar').addEventListener('click',async()=>{
    const valorPagar=modo==='total'?saldoRestante:Number(document.getElementById('modal-valor-parcial').value||0);
    const gaveta=document.getElementById('modal-gaveta-pagar').value;
    if(valorPagar<=0||valorPagar>saldoRestante) return alert('Valor inválido.');
    await pagarConta(contaId, valorPagar, gaveta);
    modal.remove();
  });
}

async function pagarConta(contaId, valorPagar, gaveta){
  const conta=await reqToPromise(getStore('contas_pagar').get(contaId));
  if(!conta) return;
  const saldoRestanteAtual=Number(conta.saldoRestante??conta.valor??0);
  const novoSaldoRestante=saldoRestanteAtual-valorPagar;
  const novoValorPago=Number(conta.valorPago||0)+valorPagar;
  const novoStatus=novoSaldoRestante<=0?'Paga':'Em Aberto';
  const hoje=new Date().toISOString().slice(0,10);

  const tx=db.transaction(['contas_pagar','financeiro_lancamentos'],'readwrite');
  tx.objectStore('contas_pagar').put({...conta, valorPago:novoValorPago, saldoRestante:Math.max(0,novoSaldoRestante), status:novoStatus, updatedAt:new Date().toISOString()});
  tx.objectStore('financeiro_lancamentos').put({id:idGen(),data:hoje,tipo:'saida',valor:valorPagar,descricao:`Pagamento: ${conta.fornecedorNome} (${conta.descricao})`,formaPagamento:gaveta,gaveta,origem:'conta_pagar',updatedAt:new Date().toISOString()});
  await txToPromise(tx);

  await enviarNotificacaoTelegram(`📋 Conta paga: ${conta.fornecedorNome} | Valor: ${moneyBR(valorPagar)} | Gaveta: ${gaveta} | Restante: ${moneyBR(Math.max(0,novoSaldoRestante))}`);
  await atualizarResumoFinanceiro(); await renderFinanceiro(); await renderContasAPagar();
}

/* ========== FECHAMENTO DE CAIXA v1.8 ========== */
async function renderTelaFechamentoCaixa(){
  const hoje=new Date().toISOString().slice(0,10);
  const lancamentos=await reqToPromise(getStore('financeiro_lancamentos').getAll());
  const hojeItems=lancamentos.filter(l=>l.data===hoje);
  const getGaveta=l=>l.gaveta||l.formaPagamento||'Dinheiro';
  /* Saldos históricos por gaveta */
  let saldoDinheiro=0, saldoPix=0, saldoTesoureiro=0;
  lancamentos.forEach(l=>{
    const v=Number(l.valor||0); const g=getGaveta(l);
    if(l.tipo==='entrada'){ if(g==='Dinheiro') saldoDinheiro+=v; else if(g==='Pix') saldoPix+=v; else if(g==='Tesoureiro') saldoTesoureiro+=v; }
    else { if(g==='Dinheiro') saldoDinheiro-=v; else if(g==='Pix') saldoPix-=v; else if(g==='Tesoureiro') saldoTesoureiro-=v; }
  });
  const totalEntradas=hojeItems.filter(l=>l.tipo==='entrada').reduce((s,l)=>s+Number(l.valor||0),0);
  const totalSaidas=hojeItems.filter(l=>l.tipo==='saida').reduce((s,l)=>s+Number(l.valor||0),0);
  const saldoEsperado=totalEntradas-totalSaidas;
  const elEnt=document.getElementById('fechamento-entradas'); if(elEnt) elEnt.textContent=moneyBR(totalEntradas);
  const elSai=document.getElementById('fechamento-saidas'); if(elSai) elSai.textContent=moneyBR(totalSaidas);
  const elSaldo=document.getElementById('fechamento-saldo-esperado'); if(elSaldo) elSaldo.textContent=moneyBR(saldoEsperado);
  /* Preencher saldos esperados por gaveta */
  const elExpDin=document.getElementById('fechamento-esperado-dinheiro'); if(elExpDin) elExpDin.textContent=moneyBR(saldoDinheiro);
  const elExpPix=document.getElementById('fechamento-esperado-pix'); if(elExpPix) elExpPix.textContent=moneyBR(saldoPix);
  const elExpTes=document.getElementById('fechamento-esperado-tesoureiro'); if(elExpTes) elExpTes.textContent=moneyBR(saldoTesoureiro);
  /* Bloquear campo Tesoureiro */
  const elTes=document.getElementById('fechamento-tesoureiro-contado'); if(elTes){ elTes.value=saldoTesoureiro.toFixed(2); elTes.readOnly=true; elTes.style.background='#f1f5f9'; }
  /* Limpar campos editáveis */
  const elDin=document.getElementById('fechamento-dinheiro-contado'); if(elDin) elDin.value='';
  const elPix=document.getElementById('fechamento-pix-contado'); if(elPix) elPix.value='';
  const elDif=document.getElementById('fechamento-diferenca'); if(elDif) elDif.textContent='';
  /* Listener de cálculo em tempo real */
  function calcDiferencas(){
    const dinContado=Number(document.getElementById('fechamento-dinheiro-contado')?.value||0);
    const pixContado=Number(document.getElementById('fechamento-pix-contado')?.value||0);
    const difDin=dinContado-saldoDinheiro; const difPix=pixContado-saldoPix;
    const elDD=document.getElementById('fechamento-dif-dinheiro'); if(elDD){ elDD.textContent=(difDin>=0?'+':'')+moneyBR(difDin); elDD.style.color=difDin>=0?'#15803d':'#b91c1c'; }
    const elDP=document.getElementById('fechamento-dif-pix'); if(elDP){ elDP.textContent=(difPix>=0?'+':'')+moneyBR(difPix); elDP.style.color=difPix>=0?'#15803d':'#b91c1c'; }
    const totalContado=dinContado+pixContado+saldoTesoureiro;
    const totalEsperado=saldoDinheiro+saldoPix+saldoTesoureiro;
    const difTotal=totalContado-totalEsperado;
    const st=difTotal===0?'✅ Conferido':difTotal>0?`➕ Sobra ${moneyBR(Math.abs(difTotal))}`:`➖ Falta ${moneyBR(Math.abs(difTotal))}`;
    const elDifEl=document.getElementById('fechamento-diferenca'); if(elDifEl){ elDifEl.textContent=st; elDifEl.style.color=difTotal>=0?'#15803d':'#b91c1c'; }
  }
  document.getElementById('fechamento-dinheiro-contado')?.addEventListener('input',calcDiferencas);
  document.getElementById('fechamento-pix-contado')?.addEventListener('input',calcDiferencas);
}
async function fecharCaixa(){
  const dinheiroContado=Number(document.getElementById('fechamento-dinheiro-contado')?.value||0);
  const pixContado=Number(document.getElementById('fechamento-pix-contado')?.value||0);
  const hoje=new Date().toISOString().slice(0,10);
  const lancamentos=await reqToPromise(getStore('financeiro_lancamentos').getAll());
  const hojeItems=lancamentos.filter(l=>l.data===hoje);
  const getGaveta=l=>l.gaveta||l.formaPagamento||'Dinheiro';
  let saldoDinheiro=0, saldoPix=0, saldoTesoureiro=0;
  lancamentos.forEach(l=>{
    const v=Number(l.valor||0); const g=getGaveta(l);
    if(l.tipo==='entrada'){ if(g==='Dinheiro') saldoDinheiro+=v; else if(g==='Pix') saldoPix+=v; else if(g==='Tesoureiro') saldoTesoureiro+=v; }
    else { if(g==='Dinheiro') saldoDinheiro-=v; else if(g==='Pix') saldoPix-=v; else if(g==='Tesoureiro') saldoTesoureiro-=v; }
  });
  const totalEntradas=hojeItems.filter(l=>l.tipo==='entrada').reduce((s,l)=>s+Number(l.valor||0),0);
  const totalSaidas=hojeItems.filter(l=>l.tipo==='saida').reduce((s,l)=>s+Number(l.valor||0),0);
  const saldoEsperado=totalEntradas-totalSaidas;
  const totalContado=dinheiroContado+pixContado+saldoTesoureiro;
  const diferenca=totalContado-(saldoDinheiro+saldoPix+saldoTesoureiro);
  const tx=db.transaction('fechamentos_caixa','readwrite');
  tx.objectStore('fechamentos_caixa').put({id:idGen(),data:hoje,totalEntradas,totalSaidas,saldoEsperado,dinheiroContado,pixContado,saldoTesoureiro,diferenca,updatedAt:new Date().toISOString()});
  await txToPromise(tx);
  const status=diferenca===0?'✅':diferenca>0?'➕':'➖';
  const elDif=document.getElementById('fechamento-diferenca');
  if(elDif){ elDif.textContent=`${status} ${moneyBR(Math.abs(diferenca))}`; elDif.style.color=diferenca>=0?'#15803d':'#b91c1c'; }
  await preencherRelatorioFechamento(hojeItems, saldoEsperado, totalContado, {dinheiroContado, pixContado, saldoTesoureiro, saldoDinheiro, saldoPix});
  const btnCompartilhar=document.getElementById('btn-compartilhar-fechamento');
  if(btnCompartilhar) btnCompartilhar.style.display='block';
  /* Enviar Super Resumo Telegram */
  await enviarSuperResumoTelegram(hojeItems, {dinheiroContado, pixContado, saldoTesoureiro, saldoDinheiro, saldoPix, diferenca, status});

  /* v2.9: Snapshot silencioso (caixa preta) + envio JSON completo via Telegram */
  if(typeof BackupManager !== 'undefined'){
    try{
      await BackupManager.salvarSnapshot(db, 'fechamento_caixa');
      await BackupManager.enviarJSONTelegram(db, _telegramToken, _telegramChatId1, _telegramChatId2);
    }catch(e){ console.error('[Fechamento] Erro no backup/envio JSON:', e); }
  }

  alert(`Caixa fechado! Diferença: ${status} ${moneyBR(Math.abs(diferenca))}`);
}

/* ========== RELATÓRIOS ========== */
async function renderRelatorioVendas(periodo){
  const vendas=await fetchAllSorted('vendas','data',true);
  const hoje=new Date(); const hojeStr=hoje.toISOString().slice(0,10);
  const mesAtual=`${hoje.getFullYear()}-${String(hoje.getMonth()+1).padStart(2,'0')}`;
  const filtradas=periodo==='hoje'?vendas.filter(v=>v.data===hojeStr):vendas.filter(v=>v.data.startsWith(mesAtual));
  const totalVendas=filtradas.length;
  const totalValor=filtradas.reduce((s,v)=>s+Number(v.total||0),0);
  const totalRecebido=filtradas.filter(v=>v.statusPagamento==='Recebido').reduce((s,v)=>s+Number(v.total||0),0);
  const totalAReceber=filtradas.filter(v=>v.statusPagamento==='Em Aberto').reduce((s,v)=>s+Number(v.saldoDevedor||0),0);
  let html=`<strong>Período: ${periodo==='hoje'?'Hoje':mesAtual}</strong><br>Quantidade: ${totalVendas}<br>Total: ${moneyBR(totalValor)}<br>Recebido: ${moneyBR(totalRecebido)}<br>A Receber: ${moneyBR(totalAReceber)}<br><br>`;
  filtradas.forEach((v)=>{ html+=`${formatDateBR(v.data)} - ${esc(v.clienteNome)}: ${moneyBR(v.total)} (${v.statusPagamento})<br>`; });
  const el=document.getElementById('relatorio-vendas-detalhe'); if(el) el.innerHTML=html;
}

/* ========== ANÁLISE MATRICIAL v1.2 ========== */
let _matrizModo = 'qtd'; /* 'qtd' ou 'fat' */

async function renderMatrizVendas(modo){
  _matrizModo = modo || _matrizModo;
  const anoInput = document.getElementById('matriz-ano');
  const mesInput = document.getElementById('matriz-mes');
  const container = document.getElementById('matriz-vendas-container');
  if(!container) return;

  const ano = anoInput ? String(anoInput.value || new Date().getFullYear()) : String(new Date().getFullYear());
  const mes = mesInput ? mesInput.value : '';

  /* Atualizar visual das abas */
  document.querySelectorAll('.matriz-tab-btn').forEach(b => b.classList.remove('active'));
  const btnAtivo = document.getElementById(_matrizModo === 'qtd' ? 'btn-matriz-qtd' : 'btn-matriz-fat');
  if(btnAtivo) btnAtivo.classList.add('active');

  const vendas = await fetchAllSorted('vendas', 'data', true);

  /* Filtrar pelo ano (e opcionalmente pelo mês) */
  const prefixo = mes ? `${ano}-${mes}` : ano;
  const filtradas = vendas.filter(v => v.data && v.data.startsWith(prefixo));

  if(!filtradas.length){
    container.innerHTML = '<div class="empty-list">Nenhuma venda encontrada para o período selecionado.</div>';
    return;
  }

  /* Montar conjunto de produtos e colunas (meses ou dias) */
  const produtosMap = {}; /* produtoNome -> true */
  const colunasSet = new Set();

  filtradas.forEach(v => {
    const col = mes ? v.data.slice(8, 10) : v.data.slice(5, 7); /* dia ou mês */
    colunasSet.add(col);
    (v.itens || []).forEach(it => {
      produtosMap[it.produtoNome || 'Desconhecido'] = true;
    });
  });

  const colunas = Array.from(colunasSet).sort();
  const produtos = Object.keys(produtosMap).sort();

  /* Nomes das colunas */
  const MESES_ABREV = ['','Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
  const nomeColuna = col => mes ? `Dia ${col}` : (MESES_ABREV[parseInt(col, 10)] || col);

  /* Montar matriz de dados: data[produto][coluna] = valor */
  const matriz = {};
  const totaisColunas = {};
  const totaisProdutos = {};
  colunas.forEach(c => { totaisColunas[c] = 0; });
  produtos.forEach(p => { totaisProdutos[p] = 0; matriz[p] = {}; colunas.forEach(c => { matriz[p][c] = 0; }); });

  filtradas.forEach(v => {
    const col = mes ? v.data.slice(8, 10) : v.data.slice(5, 7);
    (v.itens || []).forEach(it => {
      const nome = it.produtoNome || 'Desconhecido';
      const val = _matrizModo === 'qtd' ? Number(it.quantidade || 0) : Number(it.subtotal || it.valor || 0);
      if(matriz[nome] !== undefined){
        matriz[nome][col] = (matriz[nome][col] || 0) + val;
        totaisColunas[col] = (totaisColunas[col] || 0) + val;
        totaisProdutos[nome] = (totaisProdutos[nome] || 0) + val;
      }
    });
  });

  const totalGeral = Object.values(totaisProdutos).reduce((s, v) => s + v, 0);
  const isFat = _matrizModo === 'fat';
  const fmt = v => isFat ? moneyBR(v) : (v > 0 ? String(v) : '-');

  /* Construir HTML da tabela */
  let html = '<table class="matriz-tabela">';

  /* Cabeçalho */
  html += '<thead><tr><th class="col-produto">Produto</th>';
  colunas.forEach(c => { html += `<th>${nomeColuna(c)}</th>`; });
  html += '<th class="col-total">TOTAL</th></tr></thead>';

  /* Linhas de produto */
  html += '<tbody>';
  produtos.forEach(p => {
    html += `<tr><td class="col-produto">${esc(p)}</td>`;
    colunas.forEach(c => {
      const v = matriz[p][c] || 0;
      html += `<td class="${v > 0 ? 'cel-positivo' : 'cel-zero'}">${fmt(v)}</td>`;
    });
    html += `<td class="col-total">${fmt(totaisProdutos[p])}</td></tr>`;
  });

  /* Linha de totais */
  html += '<tr class="linha-total"><td class="col-produto">TOTAL</td>';
  colunas.forEach(c => { html += `<td>${fmt(totaisColunas[c] || 0)}</td>`; });
  html += `<td class="col-total">${fmt(totalGeral)}</td></tr>`;

  html += '</tbody></table>';
  container.innerHTML = html;
}

async function carregarRelatorioClienteSelect(){
  const sel=document.getElementById('relatorio-cliente-select'); if(!sel) return;
  const clientes=await fetchAllSorted('clientes');
  sel.innerHTML='<option value="">Selecione</option>';
  clientes.forEach((c)=>{ const o=document.createElement('option'); o.value=String(c.id); o.textContent=c.nome; sel.appendChild(o); });
  sel.onchange=async()=>{
    const cId=Number(sel.value); if(!cId) return;
    const vendas=await fetchAllSorted('vendas','data',true);
    const filtradas=vendas.filter(v=>v.clienteId===cId);
    const el=document.getElementById('relatorio-cliente-detalhe'); if(!el) return;
    if(!filtradas.length){ el.innerHTML='<div class="empty-list">Nenhuma venda para este cliente.</div>'; return; }
    el.innerHTML=filtradas.map((v)=>`<article class="entity-item"><div><h4 class="entity-name">${formatDateBR(v.data)}</h4><p class="entity-meta">Total: ${moneyBR(v.total)} | ${v.formaPagamento} | ${v.statusPagamento}</p></div></article>`).join('');
  };
}
async function renderRelatorioVendaMes(){
  const vendas=await fetchAllSorted('vendas','data',true);
  const hoje=new Date();
  const mesAtual=`${hoje.getFullYear()}-${String(hoje.getMonth()+1).padStart(2,'0')}`;
  const mesAnteriorDate=new Date(hoje.getFullYear(),hoje.getMonth()-1,1);
  const mesAnterior=`${mesAnteriorDate.getFullYear()}-${String(mesAnteriorDate.getMonth()+1).padStart(2,'0')}`;
  const totalAtual=vendas.filter(v=>v.data.startsWith(mesAtual)).reduce((s,v)=>s+Number(v.total||0),0);
  const totalAnterior=vendas.filter(v=>v.data.startsWith(mesAnterior)).reduce((s,v)=>s+Number(v.total||0),0);
  const variacao=totalAnterior>0?((totalAtual-totalAnterior)/totalAnterior*100).toFixed(1):0;
  const el1=document.getElementById('relatorio-mes-atual'); if(el1) el1.textContent=moneyBR(totalAtual);
  const el2=document.getElementById('relatorio-mes-anterior'); if(el2) el2.textContent=moneyBR(totalAnterior);
  const el3=document.getElementById('relatorio-mes-variacao'); if(el3) el3.textContent=`${variacao}%`;
}
async function renderRelatorioCaixaDia(){
  const hoje=new Date().toISOString().slice(0,10);
  const lancamentos=await reqToPromise(getStore('financeiro_lancamentos').getAll());
  const hojeItems=lancamentos.filter(l=>l.data===hoje);
  const entradas=hojeItems.filter(l=>l.tipo==='entrada').reduce((s,l)=>s+Number(l.valor||0),0);
  const saidas=hojeItems.filter(l=>l.tipo==='saida').reduce((s,l)=>s+Number(l.valor||0),0);
  const el1=document.getElementById('relatorio-caixa-entradas'); if(el1) el1.textContent=moneyBR(entradas);
  const el2=document.getElementById('relatorio-caixa-saidas'); if(el2) el2.textContent=moneyBR(saidas);
  const el3=document.getElementById('relatorio-caixa-saldo'); if(el3) el3.textContent=moneyBR(entradas-saidas);
  const movEl=document.getElementById('relatorio-caixa-movimentacoes'); if(!movEl) return;
  if(!hojeItems.length){ movEl.innerHTML='<div class="empty-list">Sem movimentações hoje.</div>'; return; }
  movEl.innerHTML=hojeItems.map((l)=>{
    const cls=l.tipo==='entrada'?'entry-positive':'entry-negative';
    const sinal=l.tipo==='entrada'?'+':'-';
    return `<article class="entity-item"><div><h4 class="entity-name ${cls}">${sinal} ${moneyBR(l.valor)}</h4><p class="entity-meta">${esc(l.descricao)} | ${l.gaveta||l.formaPagamento||'-'}</p></div></article>`;
  }).join('');
}

/* ========== DRE v2.5 — DEMONSTRATIVO DE RESULTADO (DUAL REGIME) ========== */

/* Regime ativo: 'competencia' ou 'caixa' */
let _dreRegime = 'competencia';

function setDRERegime(regime){
  _dreRegime = regime;
  const labelEl = document.getElementById('dre-regime-label');
  const btnComp = document.getElementById('btn-dre-regime-competencia');
  const btnCaixa = document.getElementById('btn-dre-regime-caixa');
  if(regime === 'competencia'){
    if(labelEl) labelEl.innerHTML = '📊 <strong>Regime de Competência</strong> — Receita = Vendas realizadas (tabela vendas). Despesas = Todos os custos gerados (pagos ou a pagar).';
    if(btnComp){ btnComp.className='btn-primary'; btnComp.style.flex='1'; btnComp.style.minWidth='140px'; }
    if(btnCaixa){ btnCaixa.className='btn-secondary'; btnCaixa.style.flex='1'; btnCaixa.style.minWidth='140px'; }
  } else {
    if(labelEl) labelEl.innerHTML = '💵 <strong>Regime de Caixa</strong> — Receita = Entradas reais no financeiro (Dinheiro/Pix). Despesas = Saídas efetivadas das gavetas.';
    if(btnComp){ btnComp.className='btn-secondary'; btnComp.style.flex='1'; btnComp.style.minWidth='140px'; }
    if(btnCaixa){ btnCaixa.className='btn-primary'; btnCaixa.style.flex='1'; btnCaixa.style.minWidth='140px'; }
  }
}

/* Origens que NÃO são receita/despesa operacional (transferências internas, sangrias, suprimentos) */
const _ORIGENS_NEUTRAS = new Set(['sangria','suprimento','transferencia','estorno_folha','ajuste']);

async function renderDREMensal(){
  const hoje=new Date();
  const mesSelect=document.getElementById('dre-mes-select')?.value || `${hoje.getFullYear()}-${String(hoje.getMonth()+1).padStart(2,'0')}`;

  let html = '';

  /* === Helper: detecta se lançamento é pró-labore === */
  function _ehProLabore(l){
    const desc = (l.descricao||'').toLowerCase();
    const tipo = (l.tipoCusto||'').toLowerCase();
    return desc.indexOf('pro-labore')!==-1 || desc.indexOf('pró-labore')!==-1 || desc.indexOf('prolabore')!==-1 || desc.indexOf('pro labore')!==-1 || desc.indexOf('pró labore')!==-1 || tipo.indexOf('pro-labore')!==-1 || tipo.indexOf('pró-labore')!==-1 || tipo.indexOf('prolabore')!==-1 || tipo.indexOf('pro labore')!==-1 || tipo.indexOf('pró labore')!==-1;
  }

  /* === Helper: extrai nome legível da descrição do lançamento === */
  function _extrairNome(l){
    const d = l.descricao||'';
    const idx = d.indexOf(':');
    if(idx!==-1) return d.substring(idx+1).trim();
    return d || '-';
  }

  /* === Helper: traduz origem para rótulo legível === */
  function _origemLabel(o){
    const map = {folha:'Folha',ferias:'Férias',ferias_especial:'Férias',avulso:'Pg. Avulso',vale:'Vale',compra:'Compra',conta_pagar:'Conta Paga',custo_manual:'Custo Manual'};
    return map[o] || o || '-';
  }

  /* === Helper: gera botão "Ver detalhes" e tabela oculta === */
  let _dreDetalheCounter = 0;
  function _btnDetalhes(items){
    if(!items || !items.length) return '';
    _dreDetalheCounter++;
    const uid = 'dre-det-' + _dreDetalheCounter;
    let h = ` <button onclick="(function(){var el=document.getElementById('${uid}');el.style.display=el.style.display==='none'?'':'none';})()" style="font-size:0.75rem;padding:2px 8px;margin-left:8px;cursor:pointer;background:#4169E1;color:#fff;border:none;border-radius:6px;vertical-align:middle;">\u{1F441} Ver detalhes</button>`;
    h += `<div id="${uid}" style="display:none;margin:6px 0 10px 0;">`;
    h += `<table style="width:100%;font-size:0.8rem;border-collapse:collapse;background:#fff;border:1px solid #e5e7eb;border-radius:8px;">`;
    h += `<thead><tr style="background:#4169E1;color:#fff;"><th style="padding:4px 6px;text-align:left;">Data</th><th style="padding:4px 6px;text-align:left;">Origem</th><th style="padding:4px 6px;text-align:left;">Nome</th><th style="padding:4px 6px;text-align:right;">Valor</th></tr></thead><tbody>`;
    const sorted = items.slice().sort((a,b)=>(a.data||'').localeCompare(b.data||''));
    sorted.forEach(l => {
      h += `<tr style="border-bottom:1px solid #f0f0f0;"><td style="padding:3px 6px;">${formatDateBR(l.data)}</td><td style="padding:3px 6px;">${esc(_origemLabel(l.origem))}</td><td style="padding:3px 6px;">${esc(_extrairNome(l))}</td><td style="padding:3px 6px;text-align:right;">${moneyBR(l.valor)}</td></tr>`;
    });
    h += `</tbody></table></div>`;
    return h;
  }

  if(_dreRegime === 'competencia'){
    /* ===== REGIME DE COMPETÊNCIA ===== */
    /* Receita: soma da tabela vendas (não financeiro_lancamentos) */
    const todasVendas = await reqToPromise(getStore('vendas').getAll());
    const vendasMes = todasVendas.filter(v => v.data && v.data.startsWith(mesSelect));
    const receitaVendas = vendasMes.reduce((s,v) => s + Number(v.total||0), 0);
    const receitaRecebimentos = 0; /* Competência: não conta recebimentos de prazo como nova receita */

    /* Despesas: todos os custos gerados no período (pagos ou a pagar) */
    const lancamentos = await reqToPromise(getStore('financeiro_lancamentos').getAll());
    const mesLanc = lancamentos.filter(l => l.data && l.data.startsWith(mesSelect) && !_ORIGENS_NEUTRAS.has(l.origem||''));
    const custosManuais = mesLanc.filter(l => l.tipo==='saida' && l.origem==='custo_manual');
    const tiposCustoMap = new Map();
    custosManuais.forEach(l => { const t=l.tipoCusto||'Outros'; tiposCustoMap.set(t,(tiposCustoMap.get(t)||0)+Number(l.valor||0)); });
    const comprasInsumos = mesLanc.filter(l => l.tipo==='saida' && l.origem==='compra').reduce((s,l)=>s+Number(l.valor||0),0);
    const folha = mesLanc.filter(l => l.tipo==='saida' && (l.origem==='folha'||l.origem==='ferias'||l.origem==='avulso')).reduce((s,l)=>s+Number(l.valor||0),0);
    const vales = mesLanc.filter(l => l.tipo==='saida' && l.origem==='vale').reduce((s,l)=>s+Number(l.valor||0),0);
    const contasPagas = mesLanc.filter(l => l.tipo==='saida' && l.origem==='conta_pagar').reduce((s,l)=>s+Number(l.valor||0),0);
    let totalDespesas = comprasInsumos + folha + vales + contasPagas;
    tiposCustoMap.forEach(v => totalDespesas += v);
    const totalReceitas = receitaVendas;
    const resultado = totalReceitas - totalDespesas;
    const corResultado = resultado>=0?'#15803d':'#b91c1c';

    /* --- DRE Detalhada v2.9.2: separar lançamentos para detalhamento --- */
    const _lancFolhaSemPL = mesLanc.filter(l => l.tipo==='saida' && (l.origem==='folha'||l.origem==='ferias'||l.origem==='avulso') && !_ehProLabore(l));
    const _lancVales = mesLanc.filter(l => l.tipo==='saida' && l.origem==='vale');
    const _lancProLabore = mesLanc.filter(l => l.tipo==='saida' && _ehProLabore(l));
    const _lancCompras = mesLanc.filter(l => l.tipo==='saida' && l.origem==='compra');
    const _lancContas = mesLanc.filter(l => l.tipo==='saida' && l.origem==='conta_pagar');
    const _lancCustoManualMap = new Map();
    custosManuais.filter(l => !_ehProLabore(l)).forEach(l => {
      const t = l.tipoCusto||'Outros';
      if(!_lancCustoManualMap.has(t)) _lancCustoManualMap.set(t,[]);
      _lancCustoManualMap.get(t).push(l);
    });

    /* Valores separados para exibição analítica (somente leitura) */
    const _vlrCustoPessoas = _lancFolhaSemPL.reduce((s,l)=>s+Number(l.valor||0),0) + _lancVales.reduce((s,l)=>s+Number(l.valor||0),0);
    const _vlrProLabore = _lancProLabore.reduce((s,l)=>s+Number(l.valor||0),0);

    html = `<div style="font-family:monospace;padding:16px;background:#fafafa;border-radius:14px;border:1px solid #e5e7eb;">`;
    html += `<h3 style="text-align:center;">DRE — REGIME DE COMPETÊNCIA</h3>`;
    html += `<p style="text-align:center;color:#6b7280;">${mesSelect} — IndAguaLirios</p><hr>`;
    html += `<h4>RECEITAS (Vendas Realizadas)</h4>`;
    html += `<table style="width:100%;"><tr><td>Vendas do Período</td><td style="text-align:right;">${moneyBR(receitaVendas)}</td></tr>`;
    html += `<tr style="font-weight:bold;border-top:2px solid #333;"><td>TOTAL RECEITAS</td><td style="text-align:right;">${moneyBR(totalReceitas)}</td></tr></table>`;
    html += `<br><h4>CUSTOS E DESPESAS (Gerados no Período)</h4><table style="width:100%;">`;

    /* Custos com Pessoas (sem pró-labore) */
    html += `<tr><td>Custos com Pessoas (Folha / Férias / Avulsos / Vales)</td><td style="text-align:right;">${moneyBR(_vlrCustoPessoas)}</td></tr>`;
    html += `<tr><td colspan="2">${_btnDetalhes([..._lancFolhaSemPL, ..._lancVales])}</td></tr>`;

    /* Pró-labore (grupo separado) */
    if(_vlrProLabore > 0 || _lancProLabore.length > 0){
      html += `<tr><td>Pró-labore</td><td style="text-align:right;">${moneyBR(_vlrProLabore)}</td></tr>`;
      html += `<tr><td colspan="2">${_btnDetalhes(_lancProLabore)}</td></tr>`;
    }

    /* Custos Operacionais (custos manuais por tipo, exceto pró-labore) */
    _lancCustoManualMap.forEach((items,k) => {
      const v = items.reduce((s,l)=>s+Number(l.valor||0),0);
      html += `<tr><td>${esc(k)}</td><td style="text-align:right;">${moneyBR(v)}</td></tr>`;
      html += `<tr><td colspan="2">${_btnDetalhes(items)}</td></tr>`;
    });

    /* Compras de Insumos */
    html += `<tr><td>Compras de Insumos</td><td style="text-align:right;">${moneyBR(comprasInsumos)}</td></tr>`;
    html += `<tr><td colspan="2">${_btnDetalhes(_lancCompras)}</td></tr>`;

    /* Pagamento de Contas */
    html += `<tr><td>Pagamento de Contas</td><td style="text-align:right;">${moneyBR(contasPagas)}</td></tr>`;
    html += `<tr><td colspan="2">${_btnDetalhes(_lancContas)}</td></tr>`;

    html += `<tr style="font-weight:bold;border-top:2px solid #333;"><td>TOTAL DESPESAS</td><td style="text-align:right;">${moneyBR(totalDespesas)}</td></tr></table>`;
    html += `<br><h4>RESULTADO</h4><table style="width:100%;">`;
    html += `<tr><td>Receita Bruta</td><td style="text-align:right;">${moneyBR(totalReceitas)}</td></tr>`;
    html += `<tr><td>(-) Total Despesas</td><td style="text-align:right;">${moneyBR(totalDespesas)}</td></tr>`;
    html += `<tr style="font-weight:bold;font-size:1.2em;border-top:2px solid #333;"><td>RESULTADO LÍQUIDO</td><td style="text-align:right;color:${corResultado};">${moneyBR(resultado)}</td></tr></table></div>`;

  } else {
    /* ===== REGIME DE CAIXA ===== */
    /* Receita: apenas entradas reais no financeiro (venda + recebimento), excluindo transferências */
    const lancamentos = await reqToPromise(getStore('financeiro_lancamentos').getAll());
    const mesLanc = lancamentos.filter(l => l.data && l.data.startsWith(mesSelect) && !_ORIGENS_NEUTRAS.has(l.origem||''));
    const entradasVenda = mesLanc.filter(l => l.tipo==='entrada' && l.origem==='venda').reduce((s,l)=>s+Number(l.valor||0),0);
    const entradasRecebimento = mesLanc.filter(l => l.tipo==='entrada' && l.origem==='recebimento').reduce((s,l)=>s+Number(l.valor||0),0);
    const totalReceitas = entradasVenda + entradasRecebimento;

    /* Despesas: apenas saídas efetivadas das gavetas */
    const custosManuais = mesLanc.filter(l => l.tipo==='saida' && l.origem==='custo_manual');
    const tiposCustoMap = new Map();
    custosManuais.forEach(l => { const t=l.tipoCusto||'Outros'; tiposCustoMap.set(t,(tiposCustoMap.get(t)||0)+Number(l.valor||0)); });
    const comprasInsumos = mesLanc.filter(l => l.tipo==='saida' && l.origem==='compra').reduce((s,l)=>s+Number(l.valor||0),0);
    const folha = mesLanc.filter(l => l.tipo==='saida' && (l.origem==='folha'||l.origem==='ferias'||l.origem==='avulso')).reduce((s,l)=>s+Number(l.valor||0),0);
    const vales = mesLanc.filter(l => l.tipo==='saida' && l.origem==='vale').reduce((s,l)=>s+Number(l.valor||0),0);
    const contasPagas = mesLanc.filter(l => l.tipo==='saida' && l.origem==='conta_pagar').reduce((s,l)=>s+Number(l.valor||0),0);
    let totalDespesas = comprasInsumos + folha + vales + contasPagas;
    tiposCustoMap.forEach(v => totalDespesas += v);
    const resultado = totalReceitas - totalDespesas;
    const corResultado = resultado>=0?'#15803d':'#b91c1c';

    /* --- DRE Detalhada v2.9.2: separar lançamentos para detalhamento (Caixa) --- */
    const _lancFolhaSemPL = mesLanc.filter(l => l.tipo==='saida' && (l.origem==='folha'||l.origem==='ferias'||l.origem==='avulso') && !_ehProLabore(l));
    const _lancVales = mesLanc.filter(l => l.tipo==='saida' && l.origem==='vale');
    const _lancProLabore = mesLanc.filter(l => l.tipo==='saida' && _ehProLabore(l));
    const _lancCompras = mesLanc.filter(l => l.tipo==='saida' && l.origem==='compra');
    const _lancContas = mesLanc.filter(l => l.tipo==='saida' && l.origem==='conta_pagar');
    const _lancCustoManualMap = new Map();
    custosManuais.filter(l => !_ehProLabore(l)).forEach(l => {
      const t = l.tipoCusto||'Outros';
      if(!_lancCustoManualMap.has(t)) _lancCustoManualMap.set(t,[]);
      _lancCustoManualMap.get(t).push(l);
    });

    const _vlrCustoPessoas = _lancFolhaSemPL.reduce((s,l)=>s+Number(l.valor||0),0) + _lancVales.reduce((s,l)=>s+Number(l.valor||0),0);
    const _vlrProLabore = _lancProLabore.reduce((s,l)=>s+Number(l.valor||0),0);

    html = `<div style="font-family:monospace;padding:16px;background:#fafafa;border-radius:14px;border:1px solid #e5e7eb;">`;
    html += `<h3 style="text-align:center;">DRE — REGIME DE CAIXA</h3>`;
    html += `<p style="text-align:center;color:#6b7280;">${mesSelect} — IndAguaLirios</p><hr>`;
    html += `<h4>RECEITAS (Entradas Reais no Caixa)</h4>`;
    html += `<table style="width:100%;"><tr><td>Vendas Recebidas (à Vista)</td><td style="text-align:right;">${moneyBR(entradasVenda)}</td></tr>`;
    html += `<tr><td>Recebimentos de Clientes (Prazo)</td><td style="text-align:right;">${moneyBR(entradasRecebimento)}</td></tr>`;
    html += `<tr style="font-weight:bold;border-top:2px solid #333;"><td>TOTAL RECEITAS</td><td style="text-align:right;">${moneyBR(totalReceitas)}</td></tr></table>`;
    html += `<br><h4>DESPESAS (Saídas Efetivadas)</h4><table style="width:100%;">`;

    /* Custos com Pessoas (sem pró-labore) */
    html += `<tr><td>Custos com Pessoas (Folha / Férias / Avulsos / Vales)</td><td style="text-align:right;">${moneyBR(_vlrCustoPessoas)}</td></tr>`;
    html += `<tr><td colspan="2">${_btnDetalhes([..._lancFolhaSemPL, ..._lancVales])}</td></tr>`;

    /* Pró-labore (grupo separado) */
    if(_vlrProLabore > 0 || _lancProLabore.length > 0){
      html += `<tr><td>Pró-labore</td><td style="text-align:right;">${moneyBR(_vlrProLabore)}</td></tr>`;
      html += `<tr><td colspan="2">${_btnDetalhes(_lancProLabore)}</td></tr>`;
    }

    /* Custos Operacionais (custos manuais por tipo, exceto pró-labore) */
    _lancCustoManualMap.forEach((items,k) => {
      const v = items.reduce((s,l)=>s+Number(l.valor||0),0);
      html += `<tr><td>${esc(k)}</td><td style="text-align:right;">${moneyBR(v)}</td></tr>`;
      html += `<tr><td colspan="2">${_btnDetalhes(items)}</td></tr>`;
    });

    /* Compras de Insumos */
    html += `<tr><td>Compras de Insumos</td><td style="text-align:right;">${moneyBR(comprasInsumos)}</td></tr>`;
    html += `<tr><td colspan="2">${_btnDetalhes(_lancCompras)}</td></tr>`;

    /* Pagamento de Contas */
    html += `<tr><td>Pagamento de Contas</td><td style="text-align:right;">${moneyBR(contasPagas)}</td></tr>`;
    html += `<tr><td colspan="2">${_btnDetalhes(_lancContas)}</td></tr>`;

    html += `<tr style="font-weight:bold;border-top:2px solid #333;"><td>TOTAL DESPESAS</td><td style="text-align:right;">${moneyBR(totalDespesas)}</td></tr></table>`;
    html += `<br><h4>RESULTADO</h4><table style="width:100%;">`;
    html += `<tr><td>Receita Bruta</td><td style="text-align:right;">${moneyBR(totalReceitas)}</td></tr>`;
    html += `<tr><td>(-) Total Despesas</td><td style="text-align:right;">${moneyBR(totalDespesas)}</td></tr>`;
    html += `<tr style="font-weight:bold;font-size:1.2em;border-top:2px solid #333;"><td>RESULTADO LÍQUIDO</td><td style="text-align:right;color:${corResultado};">${moneyBR(resultado)}</td></tr></table></div>`;
  }

  const el=document.getElementById('dre-mensal-conteudo'); if(el) el.innerHTML=html;
}

async function renderDREAnual(){
  const anoSelect=document.getElementById('dre-ano-select')?.value || String(new Date().getFullYear());
  const meses=['01','02','03','04','05','06','07','08','09','10','11','12'];
  const nomesMeses=['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];

  let dados;

  if(_dreRegime === 'competencia'){
    /* Competência: receita da tabela vendas, despesas do financeiro sem origens neutras */
    const todasVendas = await reqToPromise(getStore('vendas').getAll());
    const lancamentos = await reqToPromise(getStore('financeiro_lancamentos').getAll());
    dados = meses.map(m => {
      const prefix = `${anoSelect}-${m}`;
      const receitas = todasVendas.filter(v=>v.data&&v.data.startsWith(prefix)).reduce((s,v)=>s+Number(v.total||0),0);
      const despesas = lancamentos.filter(l=>l.data&&l.data.startsWith(prefix)&&l.tipo==='saida'&&!_ORIGENS_NEUTRAS.has(l.origem||'')).reduce((s,l)=>s+Number(l.valor||0),0);
      return {receitas, despesas, resultado:receitas-despesas};
    });
  } else {
    /* Caixa: entradas/saídas reais do financeiro sem origens neutras */
    const lancamentos = await reqToPromise(getStore('financeiro_lancamentos').getAll());
    dados = meses.map(m => {
      const prefix = `${anoSelect}-${m}`;
      const mesItems = lancamentos.filter(l=>l.data&&l.data.startsWith(prefix)&&!_ORIGENS_NEUTRAS.has(l.origem||''));
      const receitas = mesItems.filter(l=>l.tipo==='entrada').reduce((s,l)=>s+Number(l.valor||0),0);
      const despesas = mesItems.filter(l=>l.tipo==='saida').reduce((s,l)=>s+Number(l.valor||0),0);
      return {receitas, despesas, resultado:receitas-despesas};
    });
  }

  const totalReceitas=dados.reduce((s,d)=>s+d.receitas,0);
  const totalDespesas=dados.reduce((s,d)=>s+d.despesas,0);
  const totalResultado=totalReceitas-totalDespesas;
  const regimeLabel = _dreRegime==='competencia' ? 'COMPETÊNCIA' : 'CAIXA';

  let html=`<div class="dre-anual-container" style="overflow-x:auto;font-family:monospace;padding:16px;background:#fafafa;border-radius:14px;border:1px solid #e5e7eb;">`;
  html+=`<h3 style="text-align:center;">DRE ANUAL (${regimeLabel}) — ${anoSelect}</h3><hr>`;
  html+=`<table style="width:100%;border-collapse:collapse;font-size:0.85rem;"><thead><tr style="background:#f0f0f0;"><th style="padding:8px;text-align:left;">Item</th>`;
  nomesMeses.forEach(n=>{ html+=`<th style="padding:8px;text-align:right;">${n}</th>`; });
  html+=`<th style="padding:8px;text-align:right;font-weight:bold;">TOTAL</th></tr></thead><tbody>`;
  html+=`<tr style="color:#15803d;"><td style="padding:6px;">Receitas</td>`;
  dados.forEach(d=>{ html+=`<td style="text-align:right;padding:6px;">${moneyBR(d.receitas)}</td>`; });
  html+=`<td style="text-align:right;padding:6px;font-weight:bold;">${moneyBR(totalReceitas)}</td></tr>`;
  html+=`<tr style="color:#b91c1c;"><td style="padding:6px;">Despesas</td>`;
  dados.forEach(d=>{ html+=`<td style="text-align:right;padding:6px;">${moneyBR(d.despesas)}</td>`; });
  html+=`<td style="text-align:right;padding:6px;font-weight:bold;">${moneyBR(totalDespesas)}</td></tr>`;
  html+=`<tr style="font-weight:bold;border-top:2px solid #333;"><td style="padding:6px;">Resultado</td>`;
  dados.forEach(d=>{ const cor=d.resultado>=0?'#15803d':'#b91c1c'; html+=`<td style="text-align:right;padding:6px;color:${cor};">${moneyBR(d.resultado)}</td>`; });
  const corTotal=totalResultado>=0?'#15803d':'#b91c1c';
  html+=`<td style="text-align:right;padding:6px;color:${corTotal};">${moneyBR(totalResultado)}</td></tr>`;
  html+=`</tbody></table></div>`;

  const el=document.getElementById('dre-anual-conteudo'); if(el) el.innerHTML=html;
}

function imprimirDRE(){ window.print(); }

/* ========== RELATÓRIO DE VENDAS POR CIDADE ========== */
async function renderRelatorioCidadesMensal(){
  const mesSelect=document.getElementById('rel-cidade-mes-select')?.value;
  if(!mesSelect) return alert('Selecione o mês.');
  const vendas=await reqToPromise(getStore('vendas').getAll());
  const clientes=await reqToPromise(getStore('clientes').getAll());
  const clienteMap=new Map(clientes.map(c=>[c.id, c]));

  const filtradas=vendas.filter(v=>v.data&&v.data.startsWith(mesSelect));
  const cidadeMap=new Map();
  filtradas.forEach((v)=>{
    const cli=clienteMap.get(v.clienteId);
    const cidade=cli?.cidade||'Sem Cidade';
    if(!cidadeMap.has(cidade)) cidadeMap.set(cidade,{qtd:0,total:0});
    const reg=cidadeMap.get(cidade);
    reg.qtd++;
    reg.total+=Number(v.total||0);
  });

  const cidades=[...cidadeMap.entries()].sort((a,b)=>b[1].total-a[1].total);
  const totalGeral=cidades.reduce((s,c)=>s+c[1].total,0);
  const qtdGeral=cidades.reduce((s,c)=>s+c[1].qtd,0);

  let html=`<div style="font-family:monospace;padding:16px;background:#fafafa;border-radius:14px;border:1px solid #e5e7eb;">`;
  html+=`<h3 style="text-align:center;">VENDAS POR CIDADE — ${mesSelect}</h3>`;
  html+=`<p style="text-align:center;color:#6b7280;">IndAguaLirios</p><hr>`;
  html+=`<table style="width:100%;border-collapse:collapse;"><thead><tr style="background:#f0f0f0;"><th style="padding:8px;text-align:left;">Cidade</th><th style="padding:8px;text-align:right;">Qtd Vendas</th><th style="padding:8px;text-align:right;">Total (R$)</th></tr></thead><tbody>`;
  cidades.forEach(([cidade,dados])=>{
    html+=`<tr><td style="padding:6px;">${esc(cidade)}</td><td style="text-align:right;padding:6px;">${dados.qtd}</td><td style="text-align:right;padding:6px;">${moneyBR(dados.total)}</td></tr>`;
  });
  html+=`<tr style="font-weight:bold;border-top:2px solid #333;"><td style="padding:6px;">TOTAL</td><td style="text-align:right;padding:6px;">${qtdGeral}</td><td style="text-align:right;padding:6px;">${moneyBR(totalGeral)}</td></tr>`;
  html+=`</tbody></table></div>`;

  const el=document.getElementById('rel-cidade-mensal-conteudo'); if(el) el.innerHTML=html;
}

async function renderRelatorioCidadesAnual(){
  const anoSelect=document.getElementById('rel-cidade-ano-select')?.value || String(new Date().getFullYear());
  const vendas=await reqToPromise(getStore('vendas').getAll());
  const clientes=await reqToPromise(getStore('clientes').getAll());
  const clienteMap=new Map(clientes.map(c=>[c.id, c]));

  const meses=['01','02','03','04','05','06','07','08','09','10','11','12'];
  const nomesMeses=['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];

  /* Coletar todas as cidades */
  const todasCidades=new Set();
  vendas.filter(v=>v.data&&v.data.startsWith(anoSelect)).forEach((v)=>{
    const cli=clienteMap.get(v.clienteId);
    todasCidades.add(cli?.cidade||'Sem Cidade');
  });
  const cidadesArr=[...todasCidades].sort();

  /* Montar dados: cidade x mês */
  const dados=new Map();
  cidadesArr.forEach(c=>dados.set(c, meses.map(()=>({qtd:0,total:0}))));

  vendas.filter(v=>v.data&&v.data.startsWith(anoSelect)).forEach((v)=>{
    const cli=clienteMap.get(v.clienteId);
    const cidade=cli?.cidade||'Sem Cidade';
    const mesIdx=Number(v.data.slice(5,7))-1;
    if(mesIdx>=0&&mesIdx<12){
      dados.get(cidade)[mesIdx].qtd++;
      dados.get(cidade)[mesIdx].total+=Number(v.total||0);
    }
  });

  let html=`<div class="dre-anual-container" style="overflow-x:auto;font-family:monospace;padding:16px;background:#fafafa;border-radius:14px;border:1px solid #e5e7eb;">`;
  html+=`<h3 style="text-align:center;">VENDAS POR CIDADE — ${anoSelect} (Anual)</h3><hr>`;
  html+=`<table style="width:100%;border-collapse:collapse;font-size:0.8rem;"><thead><tr style="background:#f0f0f0;"><th style="padding:6px;text-align:left;">Cidade</th>`;
  nomesMeses.forEach(n=>{ html+=`<th style="padding:6px;text-align:right;">${n}</th>`; });
  html+=`<th style="padding:6px;text-align:right;font-weight:bold;">TOTAL</th></tr></thead><tbody>`;

  const totaisMes=meses.map(()=>0);
  let totalGeral=0;

  cidadesArr.forEach((cidade)=>{
    const mesesDados=dados.get(cidade);
    const totalCidade=mesesDados.reduce((s,m)=>s+m.total,0);
    totalGeral+=totalCidade;
    html+=`<tr><td style="padding:4px;">${esc(cidade)}</td>`;
    mesesDados.forEach((m,i)=>{ totaisMes[i]+=m.total; html+=`<td style="text-align:right;padding:4px;">${m.total>0?moneyBR(m.total):'-'}</td>`; });
    html+=`<td style="text-align:right;padding:4px;font-weight:bold;">${moneyBR(totalCidade)}</td></tr>`;
  });

  html+=`<tr style="font-weight:bold;border-top:2px solid #333;"><td style="padding:4px;">TOTAL GERAL</td>`;
  totaisMes.forEach(t=>{ html+=`<td style="text-align:right;padding:4px;">${moneyBR(t)}</td>`; });
  html+=`<td style="text-align:right;padding:4px;">${moneyBR(totalGeral)}</td></tr>`;
  html+=`</tbody></table></div>`;

  const el=document.getElementById('rel-cidade-anual-conteudo'); if(el) el.innerHTML=html;
}

function imprimirRelatorioCidades(){ window.print(); }

/* ========== BACKUP ========== */
async function exportarTodosDados(){
  const allStores=['clientes','funcionarios','fornecedores','insumos','produtos','tipos_custos','vendas','compras','producoes','movimentos_estoque','financeiro_lancamentos','folha_pagamento','vale','limites_credito','configuracoes_telegram','fechamentos_caixa','contas_pagar','cidades','comodato_movimentacoes','documentos_escada','rh_faltas'];
  const backup={};
  for(const storeName of allStores){ try{ backup[storeName]=await fetchAllSorted(storeName); }catch(e){ backup[storeName]=[]; } }
  const timestamp=new Date().toISOString().replace(/[:.]/g,'-').slice(0,-5);
  const filename=`backup_IndAgua_${timestamp}.json`;
  const dataBlob=new Blob([JSON.stringify(backup,null,2)],{type:'application/json'});
  const url=URL.createObjectURL(dataBlob);
  const link=document.createElement('a'); link.href=url; link.download=filename; link.click(); URL.revokeObjectURL(url);
  localStorage.setItem('ultimoBackup',new Date().toISOString());
  alert('Backup exportado com sucesso!');
}
async function importarTodosDados(arquivo){
  if(!arquivo) return alert('Selecione um arquivo JSON.');
  const reader=new FileReader();
  reader.onload=async(e)=>{
    try{
      const backup=JSON.parse(e.target.result);
      if(!confirm('Isso apagará TODOS os dados atuais e restaurará o backup. Deseja continuar?')) return;
      const allStores=['clientes','funcionarios','fornecedores','insumos','produtos','tipos_custos','vendas','compras','producoes','movimentos_estoque','financeiro_lancamentos','folha_pagamento','vale','limites_credito','configuracoes_telegram','fechamentos_caixa','contas_pagar','cidades','comodato_movimentacoes','documentos_escada','rh_faltas'];
      const storesDisponiveis = allStores.filter(s=>db.objectStoreNames.contains(s));
      const tx=db.transaction(storesDisponiveis,'readwrite');
      for(const storeName of storesDisponiveis){ const store=tx.objectStore(storeName); store.clear(); if(backup[storeName]){ backup[storeName].forEach((item)=>store.put(item)); } }
      await txToPromise(tx);
      alert('Backup restaurado com sucesso! As credenciais do Telegram foram reimportadas automaticamente.'); location.reload();
    }catch(e){ alert('Erro ao restaurar backup: '+e.message); }
  };
  reader.readAsText(arquivo);
}
function verificarLembreteBackup(){
  const agora=new Date(); const hora=agora.getHours(); const minuto=agora.getMinutes();
  const ultimoBackup=localStorage.getItem('ultimoBackup');
  const tempoDesdeBackup=ultimoBackup?Math.floor((new Date()-new Date(ultimoBackup))/3600000):999;
  if((hora===10&&minuto>=45&&minuto<=59||hora===15&&minuto>=45&&minuto<=59)&&tempoDesdeBackup>4){
    alert(hora===10?'Lembrete: Faça o backup do sistema antes das 11h!':'Lembrete: Faça o backup do sistema antes das 16h!');
  }
}

/* ========== TELEGRAM — FILA OFFLINE ========== */
async function enviarNotificacaoTelegram(texto){
  const mensagem={id:idGen(),texto,criadoEm:new Date().toISOString(),enviado:false,tentativas:0};
  const tx=db.transaction('telegram_queue','readwrite');
  tx.objectStore('telegram_queue').put(mensagem);
  await txToPromise(tx);
  if(navigator.onLine) await processarFilaTelegram();
}
async function processarFilaTelegram(){
  if(!navigator.onLine) return;
  if(!_telegramToken) await carregarCredenciaisTelegram();
  const token = String(_telegramToken||'').trim();
  if(!token){ console.log('[Telegram] Token nao configurado. Envio cancelado.'); return; }
  const chatId1 = String(_telegramChatId1||'').trim();
  const chatId2 = String(_telegramChatId2||'').trim();
  if(!chatId1 && !chatId2){ console.log('[Telegram] Nenhum ChatID configurado. Envio cancelado.'); return; }
  const fila=await reqToPromise(getStore('telegram_queue').getAll());
  const pendentes=fila.filter(m=>!m.enviado);
  const tokenPreview = token.length > 10 ? token.substring(0,8)+'...[oculto]' : '[token curto]';
  for(const mensagem of pendentes){
    let enviouPeloMenos1 = false;
    if(chatId1){
      const url = `https://api.telegram.org/bot${tokenPreview}/sendMessage`;
      console.log('[Telegram] Tentando enviar para ID 1:', chatId1, '| URL:', url);
      try{
        const resp = await fetch(`https://api.telegram.org/bot${token}/sendMessage`,{
          method:'POST', headers:{'Content-Type':'application/json'},
          body:JSON.stringify({chat_id:chatId1, text:mensagem.texto, parse_mode:'HTML'})
        });
        if(resp.ok){ enviouPeloMenos1 = true; console.log('[Telegram] ID 1 enviado com sucesso.'); }
        else { const errBody = await resp.text().catch(()=>''); console.warn('[Telegram] ID 1 erro HTTP', resp.status, errBody); }
      }catch(e){ console.error('[Telegram] ID 1 excecao:', e.message); }
    }
    if(chatId2){
      const url = `https://api.telegram.org/bot${tokenPreview}/sendMessage`;
      console.log('[Telegram] Tentando enviar para ID 2:', chatId2, '| URL:', url);
      try{
        const resp = await fetch(`https://api.telegram.org/bot${token}/sendMessage`,{
          method:'POST', headers:{'Content-Type':'application/json'},
          body:JSON.stringify({chat_id:chatId2, text:mensagem.texto, parse_mode:'HTML'})
        });
        if(resp.ok){ enviouPeloMenos1 = true; console.log('[Telegram] ID 2 enviado com sucesso.'); }
        else { const errBody = await resp.text().catch(()=>''); console.warn('[Telegram] ID 2 erro HTTP', resp.status, errBody); }
      }catch(e){ console.error('[Telegram] ID 2 excecao:', e.message); }
    }
    if(enviouPeloMenos1){
      const tx2=db.transaction('telegram_queue','readwrite');
      tx2.objectStore('telegram_queue').put({...mensagem,enviado:true,enviadoEm:new Date().toISOString()});
      await txToPromise(tx2);
    }
  }
}

/* ========== STUBS E EXPORTS ========== */
async function exportarClientes(){ const items=await fetchAllSorted('clientes'); if(!items.length) return alert('Nenhum cliente.'); let csv='Nome,Documento,Telefone,Cidade,LimiteCredito\n'; items.forEach((c)=>{ csv+=`"${c.nome||''}","${c.documento||''}","${c.telefone||''}","${c.cidade||''}",${c.limiteCredito||0}\n`; }); downloadCSV(csv,'clientes.csv'); }
async function exportarProdutos(){ const items=await fetchAllSorted('produtos'); if(!items.length) return alert('Nenhum produto.'); let csv='Nome,Estoque,PrecoVenda\n'; items.forEach((p)=>{ csv+=`"${p.nome||''}",${currentStock(p)},${p.precoVenda||0}\n`; }); downloadCSV(csv,'produtos.csv'); }
async function exportarFuncionarios(){ const items=await fetchAllSorted('funcionarios'); if(!items.length) return alert('Nenhum funcionário.'); let csv='Nome,CPF,Telefone,Funcao,SalarioBase\n'; items.forEach((f)=>{ csv+=`"${f.nome||''}","${f.cpf||''}","${f.telefone||''}","${f.funcao||''}",${f.salarioBase||0}\n`; }); downloadCSV(csv,'funcionarios.csv'); }
function downloadCSV(csv,filename){ const blob=new Blob([csv],{type:'text/csv;charset=utf-8;'}); const url=URL.createObjectURL(blob); const link=document.createElement('a'); link.href=url; link.download=filename; link.click(); URL.revokeObjectURL(url); }
async function renderDashboardHoje(){}
async function carregarCredenciaisTelegram(){
  try{
    const reg = await reqToPromise(getStore('configuracoes_telegram').get(1));
    if(reg){
      _telegramToken = reg.token || '';
      _telegramChatId1 = reg.chatId1 || reg.chatId || '';
      _telegramChatId2 = reg.chatId2 || '';
    }
  }catch(e){ /* silencioso */ }
}
async function carregarConfiguracoesTelegram(){
  await carregarCredenciaisTelegram();
  const elToken = document.getElementById('telegram-token');
  const elChat1 = document.getElementById('telegram-chat-id');
  const elChat2 = document.getElementById('telegram-chat-id-2');
  const elAtivo = document.getElementById('telegram-ativar');
  if(elToken) elToken.value = _telegramToken;
  if(elChat1) elChat1.value = _telegramChatId1;
  if(elChat2) elChat2.value = _telegramChatId2;
  try{
    const reg = await reqToPromise(getStore('configuracoes_telegram').get(1));
    if(elAtivo && reg) elAtivo.checked = !!reg.ativo;
  }catch(e){}
}
async function salvarConfiguracoesTelegram(e){
  if(e) e.preventDefault();
  const token = (document.getElementById('telegram-token')?.value||'').trim();
  const chatId1 = (document.getElementById('telegram-chat-id')?.value||'').trim();
  const chatId2 = (document.getElementById('telegram-chat-id-2')?.value||'').trim();
  const ativo = document.getElementById('telegram-ativar')?.checked || false;
  const tx = db.transaction('configuracoes_telegram','readwrite');
  tx.objectStore('configuracoes_telegram').put({id:1, token, chatId:chatId1, chatId1, chatId2, ativo, updatedAt:new Date().toISOString()});
  await txToPromise(tx);
  _telegramToken = token;
  _telegramChatId1 = chatId1;
  _telegramChatId2 = chatId2;
  const statusEl = document.getElementById('telegram-status');
  if(statusEl){ statusEl.textContent = '✅ Configurações salvas com sucesso!'; statusEl.style.color='#16a34a'; setTimeout(()=>{ statusEl.textContent=''; },3000); }
}
async function testarConexaoTelegram(){ await enviarNotificacaoTelegram('🔔 Teste de Conexão IndAgua v2.9 - Sucesso! \nSe você recebeu esta mensagem, o Telegram está configurado corretamente.'); alert('Mensagem de teste enviada! Verifique o Telegram.'); }


/* ========== META DE VENDAS MENSAL ========== */
function carregarMetaVendas(){
  const meta=localStorage.getItem('indagualirios_meta_vendas')||'0';
  const el=document.getElementById('meta-vendas-valor');
  if(el) el.value=meta;
  atualizarProgressoMeta();
}
function salvarMetaVendas(){
  const valor=document.getElementById('meta-vendas-valor')?document.getElementById('meta-vendas-valor').value:'0';
  localStorage.setItem('indagualirios_meta_vendas', valor);
  alert('Meta de vendas salva: '+moneyBR(Number(valor)));
  atualizarProgressoMeta();
}
async function atualizarProgressoMeta(){
  const meta=Number(localStorage.getItem('indagualirios_meta_vendas')||0);
  const el=document.getElementById('meta-vendas-progresso');
  if(!el) return;
  if(meta<=0){ el.innerHTML='<p style="color:#6b7280;">Defina uma meta para acompanhar o progresso.</p>'; return; }
  try{
    const vendas=await reqToPromise(getStore('vendas').getAll());
    const agora=new Date();
    const mesAtual=String(agora.getMonth()+1).padStart(2,'0');
    const anoAtual=String(agora.getFullYear());
    const vendasMes=vendas.filter(v=>{
      if(!v.data) return false;
      const partes=v.data.split('-');
      return partes[0]===anoAtual && partes[1]===mesAtual;
    });
    const totalVendido=vendasMes.reduce((s,v)=>s+Number(v.total||0),0);
    const pct=Math.min(100, (totalVendido/meta)*100);
    const cor=pct>=100?'#16a34a':pct>=50?'#f59e0b':'#ef4444';
    el.innerHTML=`<p><strong>Meta:</strong> ${moneyBR(meta)} | <strong>Vendido:</strong> ${moneyBR(totalVendido)} | <strong>${pct.toFixed(1)}%</strong></p><div style="background:#e5e7eb;border-radius:8px;height:20px;overflow:hidden;margin-top:6px;"><div style="background:${cor};height:100%;width:${pct}%;border-radius:8px;transition:width 0.3s;"></div></div>`;
  }catch(e){ el.innerHTML='<p style="color:#6b7280;">Erro ao calcular progresso.</p>'; }
}
/* ========== GERAÇÃO DE IMAGEM DE FECHAMENTO ========== */
/* _relatorioFechamentoTexto: guarda o texto montado para o botao de compartilhar */
let _relatorioFechamentoTexto = '';

async function preencherRelatorioFechamento(lancamentosHoje, saldoEsperado, valorContado, gavetas={}){
  const agora=new Date();
  const dataBR=formatDateBR(agora.toISOString().split('T')[0]);

  /* --- FINANCEIRO: usar gaveta (campo real) em vez de conta --- */
  const getGaveta=l=>l.gaveta||l.formaPagamento||'Dinheiro';

  const entradasPix=lancamentosHoje.filter(l=>l.tipo==='entrada' && getGaveta(l)==='Pix').reduce((s,l)=>s+Number(l.valor||0),0);
  const entradasDinheiro=lancamentosHoje.filter(l=>l.tipo==='entrada' && getGaveta(l)==='Dinheiro').reduce((s,l)=>s+Number(l.valor||0),0);
  const entradasVale=lancamentosHoje.filter(l=>l.tipo==='entrada' && (getGaveta(l)==='Prazo'||getGaveta(l)==='Vale')).reduce((s,l)=>s+Number(l.valor||0),0);

  /* Saidas normais (excluindo transferencias internas) */
  const saidasPix=lancamentosHoje.filter(l=>l.tipo==='saida' && getGaveta(l)==='Pix' && l.origem!=='transferencia').reduce((s,l)=>s+Number(l.valor||0),0);
  const saidasDinheiro=lancamentosHoje.filter(l=>l.tipo==='saida' && getGaveta(l)==='Dinheiro' && l.origem!=='transferencia').reduce((s,l)=>s+Number(l.valor||0),0);

  /* Sangrias = transferencias de saida para Tesouraria */
  const sangriasLista=lancamentosHoje.filter(l=>l.tipo==='saida' && l.origem==='transferencia');
  const totalSangrias=sangriasLista.reduce((s,l)=>s+Number(l.valor||0),0);

  /* Saldos por gaveta (acumulado historico) */
  const todosLanc=await fetchAllSorted('financeiro_lancamentos');
  let saldoDinheiro=0, saldoPix=0, saldoTesoureiro=0;
  todosLanc.forEach(l=>{
    const v=Number(l.valor||0);
    const g=l.gaveta||l.formaPagamento||'Dinheiro';
    if(l.tipo==='entrada'){
      if(g==='Dinheiro') saldoDinheiro+=v;
      else if(g==='Pix') saldoPix+=v;
      else if(g==='Tesoureiro') saldoTesoureiro+=v;
    } else {
      if(g==='Dinheiro') saldoDinheiro-=v;
      else if(g==='Pix') saldoPix-=v;
      else if(g==='Tesoureiro') saldoTesoureiro-=v;
    }
  });

  /* --- ESTOQUE --- */
  const produtos=await fetchAllSorted('produtos');
  const insumos=await fetchAllSorted('insumos');
  const produtosComEstoque=produtos.filter(p=>currentStock(p)>0);
  const insumosComEstoque=insumos.filter(i=>currentStock(i)>0);

  /* --- VENDAS DO DIA --- */
  const hoje=agora.toISOString().split('T')[0];
  const vendas=await fetchAllSorted('vendas');
  const vendasHoje=vendas.filter(v=>v.data===hoje);
  const movimentacao={};
  vendasHoje.forEach(v=>{
    if(v.itens && Array.isArray(v.itens)){
      v.itens.forEach(item=>{
        if(!movimentacao[item.produtoId]) movimentacao[item.produtoId]={nome:'',qtd:0,total:0};
        movimentacao[item.produtoId].qtd+=Number(item.quantidade||0);
        movimentacao[item.produtoId].total+=Number(item.valor||0);
      });
    }
  });
  produtos.forEach(p=>{ if(movimentacao[p.id]) movimentacao[p.id].nome=p.nome; });
  const vendasTexto=Object.values(movimentacao).filter(m=>m.qtd>0)
    .map(m=>`• ${m.nome} (${m.qtd}x): ${moneyBR(m.total)}`).join('\n')||'• Nenhuma venda hoje';

  /* --- MONTAR TEXTO DO RELATORIO --- */
  let linhasSangrias='• Nenhuma sangria';
  if(sangriasLista.length>0){
    linhasSangrias=sangriasLista.map(l=>`• ${l.descricao||'Sangria'}: ${moneyBR(Number(l.valor||0))}`).join('\n');
  }

  let linhasProdutos=produtosComEstoque.map(p=>`• ${p.nome}: ${currentStock(p)}`).join('\n')||'• Sem produtos em estoque';
  let linhasInsumos=insumosComEstoque.map(i=>`• ${i.nome}: ${currentStock(i)}`).join('\n')||'• Sem insumos em estoque';

  const dinheiroContado = gavetas.dinheiroContado || 0;
  const pixContado = gavetas.pixContado || 0;
  const saldoDinheiroEsp = gavetas.saldoDinheiro || saldoDinheiro;
  const saldoPixEsp = gavetas.saldoPix || saldoPix;
  const difDin = dinheiroContado - saldoDinheiroEsp;
  const difPix = pixContado - saldoPixEsp;
  const totalContado = dinheiroContado + pixContado + saldoTesoureiro;
  const totalEsperado = saldoDinheiroEsp + saldoPixEsp + saldoTesoureiro;
  const difTotal = totalContado - totalEsperado;
  const statusTxt = difTotal===0 ? '✅ Conferido' : difTotal>0 ? `➕ Sobra ${moneyBR(Math.abs(difTotal))}` : `➖ Falta ${moneyBR(Math.abs(difTotal))}`;
  const fmtDif = (v) => (v>=0?'✅ ':'⚠️ ') + (v>=0?'+':'') + moneyBR(v);

  _relatorioFechamentoTexto =
`📌 *FECHAMENTO DE CAIXA - ${dataBR}*

🛒 *VENDAS DO DIA:*
${vendasTexto}

💰 *ENTRADAS:*
• Pix: ${moneyBR(entradasPix)}
• Dinheiro: ${moneyBR(entradasDinheiro)}
• Vale/Prazo: ${moneyBR(entradasVale)}

💸 *SAÍDAS:*
• Pix: ${moneyBR(saidasPix)}
• Dinheiro: ${moneyBR(saidasDinheiro)}

📉 *SANGRIAS (TESOURARIA):*
${linhasSangrias}

🏦 *CONFERÊNCIA POR GAVETA:*
• 💵 Dinheiro — Esperado: ${moneyBR(saldoDinheiroEsp)} | Contado: ${moneyBR(dinheiroContado)} | ${fmtDif(difDin)}
• 📲 Pix — Esperado: ${moneyBR(saldoPixEsp)} | Contado: ${moneyBR(pixContado)} | ${fmtDif(difPix)}
• 🏛️ Tesoureiro — ${moneyBR(saldoTesoureiro)} (somente leitura)
• ${statusTxt}

📦 *PRODUTOS PARA VENDA:*
${linhasProdutos}

🛠️ *INSUMOS DE PRODUÇÃO:*
${linhasInsumos}

_IndAguaLirios v2.9_`;
}
async function enviarSuperResumoTelegram(hojeItems, gavetas){
  try{
    const hoje = new Date().toISOString().slice(0,10);
    const dataBR = formatDateBR(hoje);
    const hora = new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
    const getGaveta = l => l.gaveta||l.formaPagamento||'Dinheiro';
    /* FINANCEIRO */
    const entDin = hojeItems.filter(l=>l.tipo==='entrada'&&getGaveta(l)==='Dinheiro').reduce((s,l)=>s+Number(l.valor||0),0);
    const entPix = hojeItems.filter(l=>l.tipo==='entrada'&&getGaveta(l)==='Pix').reduce((s,l)=>s+Number(l.valor||0),0);
    const saiDin = hojeItems.filter(l=>l.tipo==='saida'&&getGaveta(l)==='Dinheiro'&&l.origem!=='transferencia').reduce((s,l)=>s+Number(l.valor||0),0);
    const saiPix = hojeItems.filter(l=>l.tipo==='saida'&&getGaveta(l)==='Pix'&&l.origem!=='transferencia').reduce((s,l)=>s+Number(l.valor||0),0);
    const sangrias = hojeItems.filter(l=>l.tipo==='saida'&&l.origem==='transferencia');
    const totalSangrias = sangrias.reduce((s,l)=>s+Number(l.valor||0),0);
    const difDin = gavetas.dinheiroContado - gavetas.saldoDinheiro;
    const difPix = gavetas.pixContado - gavetas.saldoPix;
    /* PRODUÇÃO - vendas do dia */
    const vendas = await fetchAllSorted('vendas');
    const vendasHoje = vendas.filter(v=>v.data===hoje);
    const movMap = {};
    vendasHoje.forEach(v=>{ (v.itens||[]).forEach(it=>{ if(!movMap[it.produtoNome]) movMap[it.produtoNome]={qtd:0,total:0}; movMap[it.produtoNome].qtd+=Number(it.quantidade||0); movMap[it.produtoNome].total+=Number(it.valor||0); }); });
    const producaoLinhas = Object.entries(movMap).filter(([,v])=>v.qtd>0).map(([nome,v])=>`  • ${nome}: ${v.qtd}x = ${moneyBR(v.total)}`).join('\n') || '  • Sem vendas hoje';
    /* ESTOQUE */
    const produtos = await fetchAllSorted('produtos');
    const insumos = await fetchAllSorted('insumos');
    const prodLinhas = produtos.filter(p=>currentStock(p)>0).map(p=>`  • ${p.nome}: ${currentStock(p)}`).join('\n')||'  • Sem estoque';
    const insLinhas = insumos.filter(i=>currentStock(i)>0).map(i=>`  • ${i.nome}: ${currentStock(i)}`).join('\n')||'  • Sem insumos';
    /* COMODATO por cliente */
    const comodatoMovs = await reqToPromise(getStore('comodato_movimentacoes').getAll());
    const comodatoMap = {};
    comodatoMovs.forEach(m=>{
      if(!comodatoMap[m.clienteId]) comodatoMap[m.clienteId]={nome:m.clienteNome,novo:0,velho:0};
      const delta = m.acao==='saida' ? m.quantidade : -m.quantidade;
      if(m.tipo==='Novo') comodatoMap[m.clienteId].novo+=delta;
      else comodatoMap[m.clienteId].velho+=delta;
    });
    const comodatoLinhas = Object.values(comodatoMap).filter(c=>c.novo>0||c.velho>0)
      .map(c=>`  • ${c.nome}: ${c.novo} novos / ${c.velho} velhos`).join('\n')||'  • Sem comodato ativo';
    /* CONTAS A PAGAR pendentes */
    const contasPagar = await reqToPromise(getStore('contas_pagar').getAll());
    const contasPendentes = contasPagar.filter(c=>c.status==='Em Aberto');
    const totalContasPagar = contasPendentes.reduce((s,c)=>s+Number(c.valor||0),0);
    /* DEVEDORES e ADIANTAMENTOS (saldo líquido) */
    const limites = await reqToPromise(getStore('limites_credito').getAll());
    const comSaldoLiquido = limites.map(l=>{
      const divida = Number(l.saldoDevedor||0);
      const credito = Number(l.saldoCredito||0);
      const saldoLiquido = credito - divida;
      return {...l, saldoLiquido};
    }).filter(l=>Math.abs(l.saldoLiquido)>0.009);
    const devedores = comSaldoLiquido.filter(l=>l.saldoLiquido < -0.009);
    const adiantamentos = comSaldoLiquido.filter(l=>l.saldoLiquido > 0.009);
    const devedoresLinhas = devedores.map(d=>`  • ${d.clienteNome}: ${moneyBR(Math.abs(d.saldoLiquido))}`).join('\n')||'  • Sem devedores';
    const adiantamentosLinhas = adiantamentos.map(d=>`  • ${d.clienteNome}: ${moneyBR(d.saldoLiquido)}`).join('\n')||'  • Sem adiantamentos';
    const totalDevedores = devedores.reduce((s,d)=>s+Math.abs(d.saldoLiquido),0);
    const totalAdiantamentos = adiantamentos.reduce((s,d)=>s+d.saldoLiquido,0);
    /* DOCUMENTOS - escada */
    const docs = await fetchAllSorted('documentos_escada','nivel');
    let alertasDocs = [];
    docs.forEach(d=>{ const st=getDocStatusEscada(d.dataVencimento); if(st.tipo==='vencido'||st.tipo==='alerta') alertasDocs.push(`  ⚠️ ${d.nome} (Nível ${d.nivel}): ${st.label}`); });
    const docsLinhas = alertasDocs.length ? alertasDocs.join('\n') : '  ✅ Todos os documentos em dia';
    /* MONTAR MENSAGEM */
    const fmtDif2 = (v) => (v>=0?'✅ +':'⚠️ ')+moneyBR(v);
    const msg =
`🔒 SUPER RESUMO - FECHAMENTO ${dataBR} ${hora}

💰 FINANCEIRO:
  Entradas: Dinheiro ${moneyBR(entDin)} | Pix ${moneyBR(entPix)}
  Saídas: Dinheiro ${moneyBR(saiDin)} | Pix ${moneyBR(saiPix)}
  Tesoureiro: ${moneyBR(gavetas.saldoTesoureiro)}
  Conferência: Din ${fmtDif2(difDin)} | Pix ${fmtDif2(difPix)}
  Status: ${gavetas.status} ${moneyBR(Math.abs(gavetas.diferenca))}

🔄 MOVIMENTAÇÕES INTERNAS (SANGRIAS):
${sangrias.length>0 ? sangrias.map(l=>`  • ${l.descricao||'Sangria'}: ${moneyBR(Number(l.valor||0))}`).join('\n') : '  • Nenhuma sangria hoje'}

🏭 PRODUÇÃO (VENDAS DO DIA):
${producaoLinhas}

📦 ESTOQUE:
  Produtos:
${prodLinhas}
  Insumos:
${insLinhas}

🏺 COMODATO:
${comodatoLinhas}

📉 PENDÊNCIAS:
  Contas a Pagar: ${moneyBR(totalContasPagar)} (${contasPendentes.length} conta(s))

📋 DEVEDORES (${devedores.length}) - Total: ${moneyBR(totalDevedores)}:
${devedoresLinhas}

💰 ADIANTAMENTOS (${adiantamentos.length}) - Total: ${moneyBR(totalAdiantamentos)}:
${adiantamentosLinhas}

⚠️ DOCUMENTOS/ALVARÁS:
${docsLinhas}`;
    await enviarNotificacaoTelegram(msg);
  }catch(e){ console.error('Erro ao enviar super resumo Telegram:',e); }
}
async function enviarFechamentoWhatsApp(){
  const btn=document.getElementById('btn-compartilhar-fechamento');
  if(!_relatorioFechamentoTexto){ alert('Feche o caixa primeiro para gerar o relatório.'); return; }
  const encoded=encodeURIComponent(_relatorioFechamentoTexto);
  const url=`https://wa.me/?text=${encoded}`;
  window.open(url,'_blank');
  if(btn){
    const orig=btn.textContent;
    btn.textContent='✅ WhatsApp aberto!';
    setTimeout(()=>{ btn.textContent=orig; },3000);
  }
}
/* ========== NAVIGATION ========== */
function setupNavigation(){
  document.getElementById('btn-vendas').addEventListener('click', async()=>{ await carregarClientesVenda(); await carregarProdutosVenda(); await renderVendas(); resetVendaForm(); showScreen('vendas-screen'); });
  /* Hub Compras v2.3 */
  document.getElementById('btn-compras').addEventListener('click', ()=>{ showScreen('hub-compras-screen'); });
  if(document.getElementById('btn-hc-insumos')) document.getElementById('btn-hc-insumos').addEventListener('click', async()=>{ await carregarFornecedoresCompra(); await carregarItensCompra(); await renderCompras(); resetCompraForm(); showScreen('compras-screen'); });
  if(document.getElementById('btn-hc-patrimonio')) document.getElementById('btn-hc-patrimonio').addEventListener('click', async()=>{ await renderPatrimonio(); resetPatrimonioForm(); showScreen('patrimonio-screen'); });
  document.getElementById('btn-producao').addEventListener('click', async()=>{ await carregarProdutoSelect(); await renderProducoes(); await refreshProducaoMetricas(); resetProducaoForm(); showScreen('producao-screen'); });
  document.getElementById('btn-estoque').addEventListener('click', async()=>{ await renderEstoqueGeral(); await renderMovimentosEstoque(); await verificarEstoqueMinimo(); showScreen('estoque-screen'); });
  document.getElementById('btn-financeiro').addEventListener('click', async()=>{ await carregarTiposCustosFinanceiro(); await atualizarResumoFinanceiro(); await renderFinanceiro(); await renderClientesDevedores(); resetFinanceiroForm(); showScreen('financeiro-screen'); showFinancePanel('financeiro-extrato-panel'); });
  /* Hub Gestão de Pessoas v2.2 */
  if(document.getElementById('btn-gestao-pessoas')) document.getElementById('btn-gestao-pessoas').addEventListener('click', ()=>{ showScreen('gestao-pessoas-screen'); });
  if(document.getElementById('btn-gp-folha')) document.getElementById('btn-gp-folha').addEventListener('click', async()=>{ await carregarFolhaFuncionarios(); await renderFolhaPagamentos(); resetFolhaForm(); showScreen('folha-screen'); });
  if(document.getElementById('btn-gp-vales')) document.getElementById('btn-gp-vales').addEventListener('click', async()=>{ await carregarFuncionariosVales(); await renderVales(); resetValeForm(); showScreen('vales-screen'); });
  if(document.getElementById('btn-gp-ferias')) document.getElementById('btn-gp-ferias').addEventListener('click', async()=>{ await carregarFuncionariosFeriasSelect(); await renderFeriasHistorico(); resetFeriasForm(); showScreen('ferias-screen'); });
  if(document.getElementById('btn-gp-faltas')) document.getElementById('btn-gp-faltas').addEventListener('click', async()=>{ await abrirModalFaltas(); });
  if(document.getElementById('btn-gp-avulso')) document.getElementById('btn-gp-avulso').addEventListener('click', async()=>{ await renderAvulsoHistorico(); resetAvulsoForm(); showScreen('avulso-screen'); });

  if(document.getElementById('btn-fechamento-caixa')) document.getElementById('btn-fechamento-caixa').addEventListener('click', async()=>{ await renderTelaFechamentoCaixa(); showScreen('fechamento-caixa-screen'); });
  if(document.getElementById('btn-relatorio-vendas')) document.getElementById('btn-relatorio-vendas').addEventListener('click', async()=>{ await renderRelatorioVendas('hoje'); showScreen('relatorio-vendas-screen'); });
  if(document.getElementById('btn-contas-pagar')) document.getElementById('btn-contas-pagar').addEventListener('click', async()=>{ await renderContasAPagar(); showScreen('contas-pagar-screen'); });
  if(document.getElementById('btn-dre')) document.getElementById('btn-dre').addEventListener('click', async()=>{ await renderDREMensal(); showScreen('dre-screen'); });

  /* Cidades */
  if(document.getElementById('btn-cidades')) document.getElementById('btn-cidades').addEventListener('click', async()=>{ await renderCidades(); showScreen('cidades-screen'); });
  /* Relatório Vendas por Cidade (apenas dentro de Relatórios) */
  if(document.getElementById('btn-relatorio-cidades-samuel')) document.getElementById('btn-relatorio-cidades-samuel').addEventListener('click', ()=>showScreen('relatorio-cidades-screen'));
  if(document.getElementById('btn-rel-cidade-mensal')) document.getElementById('btn-rel-cidade-mensal').addEventListener('click', renderRelatorioCidadesMensal);
  if(document.getElementById('btn-rel-cidade-anual')) document.getElementById('btn-rel-cidade-anual').addEventListener('click', renderRelatorioCidadesAnual);
  if(document.getElementById('btn-rel-cidade-imprimir')) document.getElementById('btn-rel-cidade-imprimir').addEventListener('click', imprimirRelatorioCidades);

  document.getElementById('btn-cadastros').addEventListener('click',()=>showScreen('cadastros-screen'));
  document.getElementById('btn-configuracoes').addEventListener('click',async()=>{ carregarMetaVendas(); carregarTemplatesComunicacao(); await carregarConfiguracoesTelegram(); showScreen('configuracoes-screen'); });
  if(document.getElementById('btn-comodato')) document.getElementById('btn-comodato').addEventListener('click', async()=>{ await abrirComodato(); showScreen('comodato-screen'); });
  if(document.getElementById('btn-documentos')) document.getElementById('btn-documentos').addEventListener('click', async()=>{ await abrirDocumentosEscada(); showScreen('documentos-screen'); });
  if(document.getElementById('btn-engenharia-custos')) document.getElementById('btn-engenharia-custos').addEventListener('click', async()=>{ await renderEngenhariaCustos(); showScreen('engenharia-custos-screen'); });
  document.getElementById('btn-clientes').addEventListener('click', async()=>{ await renderClientes(); showScreen('clientes-screen'); });
  document.getElementById('btn-funcionarios').addEventListener('click', async()=>{ await renderFuncionarios(); showScreen('funcionarios-screen'); });
  document.getElementById('btn-fornecedores').addEventListener('click', async()=>{ await renderFornecedores(); showScreen('fornecedores-screen'); });
  document.getElementById('btn-produtos').addEventListener('click', async()=>{ await renderProdutos(); showScreen('produtos-screen'); });
  document.getElementById('btn-insumos').addEventListener('click', async()=>{ await renderInsumos(); showScreen('insumos-screen'); });
  document.getElementById('btn-tipos-custos').addEventListener('click', async()=>{ await renderTiposCustos(); showScreen('tipos-custos-screen'); });
  document.querySelectorAll('[data-back]').forEach((btn)=>btn.addEventListener('click',()=>showScreen(btn.dataset.back)));
  document.getElementById('btn-add-insumo-receita').addEventListener('click',()=>adicionarLinhaFichaTecnica());
  const btnAddItem=document.getElementById('btn-add-item-venda'); if(btnAddItem) btnAddItem.addEventListener('click',async(e)=>{ e.preventDefault(); e.stopPropagation(); try{ await adicionarItemAoPedido(); }catch(err){ console.error('Erro ao adicionar item:',err); alert('Erro ao adicionar item ao pedido'); } });
  document.getElementById('venda-produto-id').addEventListener('change',atualizarPrecoVenda);
  document.getElementById('venda-cliente-id').addEventListener('change',atualizarLimiteDisponivel);
  document.getElementById('venda-forma-pagamento').addEventListener('change',validarLimiteVenda);
  document.getElementById('venda-autorizacao-especial').addEventListener('change',validarLimiteVenda);
  /* Valor pago: mostrar troco/crédito em tempo real */
  const elValorPago = document.getElementById('venda-valor-pago');
  if(elValorPago) elValorPago.addEventListener('input', ()=>{
    const total = Number(document.getElementById('venda-total').value||0);
    const pago = Number(elValorPago.value||0);
    const trocoBox = document.getElementById('venda-troco-box');
    const trocoVal = document.getElementById('venda-troco-valor');
    if(trocoBox && trocoVal){
      if(pago > 0 && pago !== total){
        const diff = pago - total;
        trocoVal.textContent = diff > 0 ? `Crédito gerado: ${moneyBR(diff)}` : `Falta: ${moneyBR(Math.abs(diff))}`;
        trocoBox.style.background = diff > 0 ? '#d1fae5' : '#fee2e2';
        trocoBox.style.borderColor = diff > 0 ? '#10b981' : '#ef4444';
        trocoBox.style.display = 'block';
        trocoBox.classList.remove('hidden');
      } else {
        trocoBox.classList.add('hidden');
      }
    }
  });
  /* Botão Usar Crédito: preenche valor-pago com total - credito */
  const btnUsarCredito = document.getElementById('btn-usar-credito');
  if(btnUsarCredito) btnUsarCredito.addEventListener('click', async ()=>{
    const clienteId = Number(document.getElementById('venda-cliente-id').value);
    if(!clienteId) return;
    const reg = await reqToPromise(getStore('limites_credito').get(clienteId));
    const credito = Number(reg?.saldoCredito||0);
    const total = Number(document.getElementById('venda-total').value||0);
    const valorPagoEl = document.getElementById('venda-valor-pago');
    if(valorPagoEl){
      const valorComCredito = Math.max(0, total - credito);
      valorPagoEl.value = valorComCredito.toFixed(2);
      valorPagoEl.dispatchEvent(new Event('input'));
    }
  });
  document.getElementById('venda-quantidade').addEventListener('input',atualizarSubtotalItemVenda);
  document.getElementById('venda-preco-unitario').addEventListener('input',atualizarSubtotalItemVenda);
  document.getElementById('producao-produto-id').addEventListener('change',atualizarPreviewProducao);
  document.getElementById('producao-quantidade').addEventListener('input',atualizarPreviewProducao);
  document.getElementById('compra-item-tipo').addEventListener('change',carregarItensCompra);
  document.getElementById('compra-quantidade').addEventListener('input',atualizarTotalCompra);
  document.getElementById('compra-preco-unitario').addEventListener('input',atualizarTotalCompra);
  document.getElementById('filtro-movimento-tipo').addEventListener('change',renderMovimentosEstoque);

  /* Forma de pagamento compra: mostrar/ocultar data vencimento */
  const compraForma=document.getElementById('compra-forma-pagamento');
  if(compraForma){
    compraForma.addEventListener('change',()=>{
      const vctoField=document.getElementById('compra-data-vencimento')?.closest('.field');
      if(vctoField) vctoField.style.display=compraForma.value==='Prazo'?'block':'none';
    });
  }

  /* Folha: calcular total ao mudar adicionais/descontos */
  const folhaAd=document.getElementById('folha-adicionais');
  const folhaDesc=document.getElementById('folha-descontos');
  if(folhaAd) folhaAd.addEventListener('input',calcularFolhaTotal);
  if(folhaDesc) folhaDesc.addEventListener('input',calcularFolhaTotal);
  /* v2.8: Recalcular faltas ao mudar mês/ano de referência */
  const folhaMesRef=document.getElementById('folha-mes-referencia');
  const folhaAnoRef=document.getElementById('folha-ano-referencia');
  async function recalcularFaltasFolha(){ const funcId=Number(document.getElementById('folha-funcionario-id').value); if(!funcId) return; const salBase=Number(document.getElementById('folha-salario-base').value||0); const mesRef=document.getElementById('folha-mes-referencia').value; const anoRef=document.getElementById('folha-ano-referencia').value; if(!mesRef||!anoRef) return; const qtdFaltas=await contarFaltasMes(funcId,mesRef,anoRef); const descontoFaltas=calcularDescontoFaltas(salBase,qtdFaltas); const elFQ=document.getElementById('folha-faltas-qtd'); const elFD=document.getElementById('folha-faltas-desconto'); if(elFQ) elFQ.value=qtdFaltas; if(elFD) elFD.value=descontoFaltas.toFixed(2); const totalVales=Number(document.getElementById('folha-vales-pendentes').value||0); document.getElementById('folha-descontos').value=(totalVales+descontoFaltas).toFixed(2); calcularFolhaTotal(); }
  if(folhaMesRef) folhaMesRef.addEventListener('change',recalcularFaltasFolha);
  if(folhaAnoRef) folhaAnoRef.addEventListener('change',recalcularFaltasFolha);

  /* Financeiro tabs */
  document.getElementById('btn-fin-tab-extrato').addEventListener('click', async()=>{ await renderFinanceiro(); showFinancePanel('financeiro-extrato-panel'); });
  document.getElementById('btn-fin-tab-custo').addEventListener('click', async()=>{ await carregarTiposCustosFinanceiro(); resetFinanceiroForm(); showFinancePanel('financeiro-custo-panel'); });
  document.getElementById('btn-fin-tab-devedores').addEventListener('click', async()=>{ await renderClientesDevedores(); showFinancePanel('financeiro-devedores-panel'); });
  document.getElementById('btn-fin-tab-relatorios').addEventListener('click', async()=>{ await carregarRelatorioClienteSelect(); await renderRelatorioVendaMes(); await renderRelatorioCaixaDia(); showFinancePanel('financeiro-relatorios-panel'); showRelatorioPanel('relatorio-caixa-dia-panel'); });
  if(document.getElementById('btn-fin-transferir')) document.getElementById('btn-fin-transferir').addEventListener('click',()=>{ document.getElementById('modal-transferir').style.display='flex'; });
  if(document.getElementById('btn-confirmar-transferir')) document.getElementById('btn-confirmar-transferir').addEventListener('click',async()=>{ const origem=document.getElementById('transfer-origem').value; const destino=document.getElementById('transfer-destino').value; const valor=Number(document.getElementById('transfer-valor').value||0); if(!origem || !destino || valor<=0) return alert('Preenchimento invalido.'); if(origem===destino) return alert('Origem e destino devem ser diferentes.'); await transferirFundos(origem, destino, valor); document.getElementById('transfer-valor').value=''; document.getElementById('transfer-origem').value=''; document.getElementById('transfer-destino').value=''; document.getElementById('modal-transferir').style.display='none'; });
  if(document.getElementById('btn-cancelar-transferir')) document.getElementById('btn-cancelar-transferir').addEventListener('click',()=>{ document.getElementById('modal-transferir').style.display='none'; });
  /* v2.8.1: Modal de Faltas */
  if(document.getElementById('btn-confirmar-falta')) document.getElementById('btn-confirmar-falta').addEventListener('click', async()=>{ await confirmarFaltaModal(); });
  if(document.getElementById('btn-cancelar-falta')) document.getElementById('btn-cancelar-falta').addEventListener('click',()=>{ document.getElementById('modal-faltas').style.display='none'; });
  if(document.getElementById('btn-rel-tab-cliente')) document.getElementById('btn-rel-tab-cliente').addEventListener('click', async()=>{ await carregarRelatorioClienteSelect(); showRelatorioPanel('relatorio-cliente-panel'); });
  if(document.getElementById('btn-rel-tab-venda-mes')) document.getElementById('btn-rel-tab-venda-mes').addEventListener('click', async()=>{ await renderRelatorioVendaMes(); showRelatorioPanel('relatorio-venda-mes-panel'); });
  if(document.getElementById('btn-rel-tab-caixa-dia')) document.getElementById('btn-rel-tab-caixa-dia').addEventListener('click', async()=>{ await renderRelatorioCaixaDia(); showRelatorioPanel('relatorio-caixa-dia-panel'); });

  /* Fechamento */
  if(document.getElementById('btn-fechamento-confirmar')) document.getElementById('btn-fechamento-confirmar').addEventListener('click',fecharCaixa);
  if(document.getElementById('btn-compartilhar-fechamento')) document.getElementById('btn-compartilhar-fechamento').addEventListener('click',enviarFechamentoWhatsApp);
  if(document.getElementById('relatorio-vendas-hoje')) document.getElementById('relatorio-vendas-hoje').addEventListener('click',()=>renderRelatorioVendas('hoje'));
  if(document.getElementById('relatorio-vendas-mes')) document.getElementById('relatorio-vendas-mes').addEventListener('click',()=>renderRelatorioVendas('mes'));

  /* Matriz de vendas v1.2 */
  const matrizAnoEl = document.getElementById('matriz-ano');
  if(matrizAnoEl && !matrizAnoEl.value) matrizAnoEl.value = new Date().getFullYear();
  if(document.getElementById('btn-matriz-qtd')) document.getElementById('btn-matriz-qtd').addEventListener('click', ()=>renderMatrizVendas('qtd'));
  if(document.getElementById('btn-matriz-fat')) document.getElementById('btn-matriz-fat').addEventListener('click', ()=>renderMatrizVendas('fat'));
  if(document.getElementById('matriz-ano')) document.getElementById('matriz-ano').addEventListener('change', ()=>renderMatrizVendas());
  if(document.getElementById('matriz-mes')) document.getElementById('matriz-mes').addEventListener('change', ()=>renderMatrizVendas());

  /* DRE */
  if(document.getElementById('btn-dre-mensal')) document.getElementById('btn-dre-mensal').addEventListener('click',renderDREMensal);
  if(document.getElementById('btn-dre-anual')) document.getElementById('btn-dre-anual').addEventListener('click',renderDREAnual);
  if(document.getElementById('btn-dre-imprimir')) document.getElementById('btn-dre-imprimir').addEventListener('click',imprimirDRE);
  if(document.getElementById('btn-dre-regime-competencia')) document.getElementById('btn-dre-regime-competencia').addEventListener('click',()=>{ setDRERegime('competencia'); renderDREMensal(); });
  if(document.getElementById('btn-dre-regime-caixa')) document.getElementById('btn-dre-regime-caixa').addEventListener('click',()=>{ setDRERegime('caixa'); renderDREMensal(); });
  if(document.getElementById('dre-mes-select')) document.getElementById('dre-mes-select').addEventListener('change',renderDREMensal);
  if(document.getElementById('dre-ano-select')) document.getElementById('dre-ano-select').addEventListener('change',renderDREAnual);
}
function showFinancePanel(panelId){ document.querySelectorAll('.finance-panel').forEach((p)=>p.classList.add('hidden')); const p=document.getElementById(panelId); if(p) p.classList.remove('hidden'); }
function showRelatorioPanel(panelId){ document.querySelectorAll('.relatorio-panel').forEach((p)=>p.classList.add('hidden')); const p=document.getElementById(panelId); if(p) p.classList.remove('hidden'); }
async function registerServiceWorker(){ if('serviceWorker' in navigator) try{ await navigator.serviceWorker.register('sw.js'); }catch(e){ console.log('SW registration failed:',e); } }

/* ========== INIT ========== */
document.addEventListener('DOMContentLoaded', async()=>{
  try{
    await initDB();
    window.addEventListener('online', async()=>{ console.log('Conexão restaurada. Processando fila Telegram...'); await processarFilaTelegram(); });
    setInterval(verificarLembreteBackup,5*60*1000);
    resetClienteForm(); resetFuncionarioForm(); resetFornecedorForm(); resetInsumoForm();
    resetTipoCustoForm(); resetProdutoForm(); resetVendaForm(); resetCompraForm();
    resetProducaoForm(); resetFinanceiroForm(); resetValeForm();
    document.getElementById('cliente-form').addEventListener('submit',salvarCliente);
    document.getElementById('funcionario-form').addEventListener('submit',salvarFuncionario);
    document.getElementById('fornecedor-form').addEventListener('submit',salvarFornecedor);
    document.getElementById('insumo-form').addEventListener('submit',salvarInsumo);
    document.getElementById('tipo-custo-form').addEventListener('submit',salvarTipoCusto);
    document.getElementById('produto-form').addEventListener('submit',salvarProduto);
    document.getElementById('venda-form').addEventListener('submit',salvarVenda);
    document.getElementById('compra-form').addEventListener('submit',salvarCompra);
    document.getElementById('producao-form').addEventListener('submit',registrarProducao);
    document.getElementById('financeiro-form').addEventListener('submit',salvarLancamentoFinanceiro);
    document.getElementById('folha-form').addEventListener('submit',salvarPagamentoFolha);
    document.getElementById('btn-cancelar-cliente').addEventListener('click',resetClienteForm);
    document.getElementById('btn-cancelar-funcionario').addEventListener('click',resetFuncionarioForm);
    document.getElementById('btn-cancelar-fornecedor').addEventListener('click',resetFornecedorForm);
    document.getElementById('btn-cancelar-insumo').addEventListener('click',resetInsumoForm);
    document.getElementById('btn-cancelar-tipo-custo').addEventListener('click',resetTipoCustoForm);
    document.getElementById('btn-cancelar-produto').addEventListener('click',resetProdutoForm);
    document.getElementById('btn-cancelar-venda').addEventListener('click',resetVendaForm);
    document.getElementById('btn-cancelar-compra').addEventListener('click',resetCompraForm);
    document.getElementById('btn-reset-producao').addEventListener('click',resetProducaoForm);
    document.getElementById('btn-cancelar-financeiro').addEventListener('click',resetFinanceiroForm);
    document.getElementById('btn-cancelar-folha').addEventListener('click',resetFolhaForm);
    if(document.getElementById('vale-form')) document.getElementById('vale-form').addEventListener('submit',registrarVale);
    if(document.getElementById('btn-cancelar-vale')) document.getElementById('btn-cancelar-vale').addEventListener('click',resetValeForm);
    if(document.getElementById('ferias-form')) document.getElementById('ferias-form').addEventListener('submit',salvarPagamentoFerias);
    if(document.getElementById('avulso-form')) document.getElementById('avulso-form').addEventListener('submit',salvarPagamentoAvulso);
    if(document.getElementById('patrimonio-form')) document.getElementById('patrimonio-form').addEventListener('submit',salvarPatrimonio);
    if(document.getElementById('btn-exportar-total')) document.getElementById('btn-exportar-total').addEventListener('click',exportarTodosDados);
    if(document.getElementById('btn-importar-total')) document.getElementById('btn-importar-total').addEventListener('click',()=>document.getElementById('file-importar-total').click());
    if(document.getElementById('file-importar-total')) document.getElementById('file-importar-total').addEventListener('change',(e)=>importarTodosDados(e.target.files[0]));
    if(document.getElementById('btn-exportar-clientes')) document.getElementById('btn-exportar-clientes').addEventListener('click',exportarClientes);
    if(document.getElementById('btn-exportar-produtos')) document.getElementById('btn-exportar-produtos').addEventListener('click',exportarProdutos);
    if(document.getElementById('btn-exportar-funcionarios')) document.getElementById('btn-exportar-funcionarios').addEventListener('click',exportarFuncionarios);
    if(document.getElementById('telegram-form')) document.getElementById('telegram-form').addEventListener('submit', async(e)=>{ await salvarConfiguracoesTelegram(e); });
    if(document.getElementById('btn-testar-telegram')) document.getElementById('btn-testar-telegram').addEventListener('click',testarConexaoTelegram);
    if(document.getElementById('btn-salvar-meta-vendas')) document.getElementById('btn-salvar-meta-vendas').addEventListener('click',salvarMetaVendas);
    if(document.getElementById('btn-salvar-templates')) document.getElementById('btn-salvar-templates').addEventListener('click',salvarTemplatesComunicacao);
    /* Cidade form */
    if(document.getElementById('cidade-form')) document.getElementById('cidade-form').addEventListener('submit',salvarCidade);
    if(document.getElementById('btn-cancelar-cidade')) document.getElementById('btn-cancelar-cidade').addEventListener('click',resetCidadeForm);
    setupNavigation();
    await renderCidades(); await carregarCidadesSelect();
    await renderClientes(); await renderFuncionarios(); await renderFornecedores();
    await renderInsumos(); await renderTiposCustos(); await renderProdutos();
    await renderVendas(); await renderCompras(); await renderProducoes();
    await renderMovimentosEstoque(); await atualizarResumoFinanceiro();
    await renderFinanceiro(); await renderClientesDevedores();
    await renderFolhaPagamentos(); await renderDashboardHoje();
    await carregarClientesVenda(); await carregarProdutosVenda();
    await carregarFornecedoresCompra(); await carregarItensCompra();
    await carregarProdutoSelect(); await carregarTiposCustosFinanceiro();
    await carregarFolhaFuncionarios(); await carregarConfiguracoesTelegram();
    await renderEstoqueGeral(); await refreshProducaoMetricas();
    await carregarCidadesSelect();
    await registerServiceWorker();
    // v2.0: Alerta automático de documentos ao iniciar removido (silêncio total na abertura)
    showScreen('dashboard-screen');
  }catch(error){
    console.error('Erro ao iniciar o sistema:', error);
  }
});

/* ========== COMODATO DE GARRAFÕES v1.6 ========== */

let comodatoClienteAtual = null;

async function abrirComodato(){
  // Carrega clientes no select
  const clientes = await fetchAllSorted('clientes');
  const sel = document.getElementById('comodato-cliente-select');
  if(!sel) return;
  sel.innerHTML = '<option value="">Selecione um cliente...</option>';
  clientes.forEach((c)=>{
    const o = document.createElement('option');
    o.value = String(c.id);
    o.textContent = c.nome;
    sel.appendChild(o);
  });
  // Esconde ficha
  const ficha = document.getElementById('comodato-ficha-section');
  if(ficha) ficha.style.display = 'none';
  comodatoClienteAtual = null;
  // Renderiza lista geral
  await renderComodatoGeral();
  // Listener de seleção
  sel.onchange = async()=>{
    const clienteId = Number(sel.value);
    if(!clienteId){ if(ficha) ficha.style.display='none'; comodatoClienteAtual=null; return; }
    const cliente = await reqToPromise(getStore('clientes').get(clienteId));
    if(!cliente) return;
    comodatoClienteAtual = cliente;
    await renderComodatoFicha(cliente);
    if(ficha) ficha.style.display='';
  };
  // Formulário
  const form = document.getElementById('comodato-form');
  if(form){
    form.onsubmit = async(e)=>{
      e.preventDefault();
      if(!comodatoClienteAtual) return alert('Selecione um cliente.');
      const data = document.getElementById('comodato-data').value;
      const acao = document.getElementById('comodato-acao').value; // 'saida' ou 'entrada'
      const tipo = document.getElementById('comodato-tipo').value; // 'Novo' ou 'Velho'
      const quantidade = Number(document.getElementById('comodato-quantidade').value||0);
      const observacao = document.getElementById('comodato-observacao').value.trim();
      if(!data || quantidade <= 0) return alert('Preencha todos os campos obrigatórios.');
      // Salva movimentação
      const mov = {
        id: idGen(),
        clienteId: comodatoClienteAtual.id,
        clienteNome: comodatoClienteAtual.nome,
        data, acao, tipo, quantidade, observacao,
        updatedAt: new Date().toISOString()
      };
      const tx = db.transaction('comodato_movimentacoes','readwrite');
      tx.objectStore('comodato_movimentacoes').put(mov);
      await txToPromise(tx);
      // Calcula saldo atual para Telegram
      const saldos = await calcularSaldoComodato(comodatoClienteAtual.id);
      const acaoLabel = acao === 'saida' ? 'Saída (Empréstimo)' : 'Entrada (Retorno)';
      const saldoTotal = saldos.novo + saldos.velho;
      const isCredito = saldoTotal < 0;
      const saldoLabel = isCredito
        ? `${saldoTotal} (Crédito do Cliente)`
        : `${saldoTotal} (Novos: ${saldos.novo} | Velhos: ${saldos.velho})`;
      await enviarNotificacaoTelegram(
        `🏺 COMODATO ATUALIZADO\n👤 Cliente: ${comodatoClienteAtual.nome}\n🔃 Ação: ${acaoLabel} de ${quantidade} Garrafão ${tipo}\n📊 Saldo: ${saldoLabel}`
      );
      form.reset();
      document.getElementById('comodato-data').value = new Date().toISOString().slice(0,10);
      await renderComodatoFicha(comodatoClienteAtual);
      await renderComodatoGeral();
      const alertMsg = isCredito
        ? `✅ Movimentação registrada! Saldo: ${saldoTotal} (Crédito do Cliente).`
        : `✅ Movimentação registrada! Saldo atual: ${saldoTotal} garrafão(ões).`;
      alert(alertMsg);
    };
  }
  // Botão cancelar
  const btnCancelar = document.getElementById('btn-cancelar-comodato');
  if(btnCancelar) btnCancelar.onclick = ()=>{
    const form2 = document.getElementById('comodato-form');
    if(form2){ form2.reset(); document.getElementById('comodato-data').value = new Date().toISOString().slice(0,10); }
  };
  // Preenche data de hoje
  const dataField = document.getElementById('comodato-data');
  if(dataField && !dataField.value) dataField.value = new Date().toISOString().slice(0,10);
  // Botao WhatsApp Atualizar Cliente (v2.9.1)
  const btnWhatsComodato = document.getElementById('btn-whatsapp-comodato');
  if(btnWhatsComodato) btnWhatsComodato.onclick = async()=>{
    if(!comodatoClienteAtual) return alert('Selecione um cliente primeiro.');
    await enviarWhatsAppComodato(comodatoClienteAtual);
  };
}

/* ========== WHATSAPP COMODATO v2.9.1 ========== */

function gerarMensagemComodato(cliente, saldoNovo, saldoVelho){
  let linhas = [];
  if(saldoNovo > 0){
    linhas.push('Voc\u00ea est\u00e1 com ' + saldoNovo + ' garraf\u00f5es novos emprestados da empresa.');
  } else if(saldoNovo < 0){
    linhas.push('A empresa est\u00e1 com ' + Math.abs(saldoNovo) + ' garraf\u00f5es novos seus.');
  }
  if(saldoVelho > 0){
    linhas.push('Voc\u00ea est\u00e1 com ' + saldoVelho + ' garraf\u00f5es velhos emprestados da empresa.');
  } else if(saldoVelho < 0){
    linhas.push('A empresa est\u00e1 com ' + Math.abs(saldoVelho) + ' garraf\u00f5es velhos seus.');
  }
  if(linhas.length === 0){
    return null;
  }
  let msg = 'Ol\u00e1 ' + cliente.nome + ', essa mensagem \u00e9 autom\u00e1tica.\n\n';
  msg += 'Segue sua posi\u00e7\u00e3o de garraf\u00f5es junto \u00e0 empresa neste momento:\n\n';
  msg += linhas.join('\n');
  msg += '\n\nAtenciosamente,\n\u00c1gua L\u00edrios';
  return msg;
}

async function enviarWhatsAppComodato(cliente){
  const telefone = (cliente.telefone || '').replace(/\D/g, '');
  if(!telefone) return alert('Cliente sem telefone cadastrado. Cadastre o telefone primeiro.');
  const saldos = await calcularSaldoComodato(cliente.id);
  const msg = gerarMensagemComodato(cliente, saldos.novo, saldos.velho);
  if(!msg) return alert('Este cliente n\u00e3o possui saldo de garraf\u00f5es (novos ou velhos) para informar.');
  const tel = telefone.startsWith('55') ? telefone : '55' + telefone;
  const url = 'https://wa.me/' + tel + '?text=' + encodeURIComponent(msg);
  window.open(url, '_blank');
}

async function calcularSaldoComodato(clienteId){
  const all = await reqToPromise(getStore('comodato_movimentacoes').getAll());
  const movs = all.filter(m => m.clienteId === clienteId);
  let novo = 0, velho = 0;
  movs.forEach(m=>{
    const delta = m.acao === 'saida' ? m.quantidade : -m.quantidade;
    if(m.tipo === 'Novo') novo += delta;
    else velho += delta;
  });
  return { novo, velho };
}

async function renderComodatoFicha(cliente){
  const saldos = await calcularSaldoComodato(cliente.id);
  document.getElementById('comodato-cliente-nome-titulo').textContent = `Ficha: ${cliente.nome}`;
  /* Saldo Novos */
  const elNovo = document.getElementById('comodato-saldo-novo');
  if(elNovo){
    elNovo.textContent = saldos.novo < 0 ? `${saldos.novo} (Crédito do Cliente)` : saldos.novo;
    elNovo.style.color = saldos.novo < 0 ? '#7c3aed' : '#1e3a5f';
    elNovo.style.fontWeight = '700';
  }
  /* Saldo Velhos */
  const elVelho = document.getElementById('comodato-saldo-velho');
  if(elVelho){
    elVelho.textContent = saldos.velho < 0 ? `${saldos.velho} (Crédito do Cliente)` : saldos.velho;
    elVelho.style.color = saldos.velho < 0 ? '#7c3aed' : '#1e3a5f';
    elVelho.style.fontWeight = '700';
  }
  // Alerta de baixo movimento (>60 dias sem retorno)
  const all = await reqToPromise(getStore('comodato_movimentacoes').getAll());
  const movs = all.filter(m => m.clienteId === cliente.id).sort((a,b)=>b.data.localeCompare(a.data));
  const ultimoRetorno = movs.find(m => m.acao === 'entrada');
  const alerta = document.getElementById('comodato-alerta-baixo-movimento');
  if(alerta){
    const temSaldo = (saldos.novo + saldos.velho) > 0;
    if(temSaldo){
      if(!ultimoRetorno){
        // Nunca houve retorno — verifica se primeira saída foi há mais de 60 dias
        const primeiraSaida = movs.filter(m=>m.acao==='saida').sort((a,b)=>a.data.localeCompare(b.data))[0];
        if(primeiraSaida){
          const diasSemRetorno = Math.floor((new Date() - new Date(primeiraSaida.data)) / (1000*60*60*24));
          alerta.style.display = diasSemRetorno > 60 ? 'block' : 'none';
        } else { alerta.style.display = 'none'; }
      } else {
        const diasSemRetorno = Math.floor((new Date() - new Date(ultimoRetorno.data)) / (1000*60*60*24));
        alerta.style.display = diasSemRetorno > 60 ? 'block' : 'none';
      }
    } else { alerta.style.display = 'none'; }
  }
  // Histórico
  const lista = document.getElementById('comodato-historico-lista');
  const totalEl = document.getElementById('comodato-historico-total');
  if(totalEl) totalEl.textContent = `${movs.length} registros`;
  if(lista){
    if(!movs.length){ lista.innerHTML = '<div class="empty-list">Nenhuma movimentação registrada.</div>'; return; }
    lista.innerHTML = movs.map(m=>{
      const acaoIcon = m.acao === 'saida' ? '📤' : '📥';
      const acaoLabel = m.acao === 'saida' ? 'Saída' : 'Retorno';
      return `<article class="entity-item"><div class="row-head"><div><h4 class="entity-name">${acaoIcon} ${acaoLabel} — ${m.quantidade}x Garrafão ${m.tipo}</h4><p class="entity-meta">${formatDateBR(m.data)}${m.observacao ? ' | ' + esc(m.observacao) : ''}</p></div></div></article>`;
    }).join('');
  }
}

async function renderComodatoGeral(){
  const all = await reqToPromise(getStore('comodato_movimentacoes').getAll());
  // Agrupa por cliente
  const mapa = {};
  all.forEach(m=>{
    if(!mapa[m.clienteId]) mapa[m.clienteId] = { clienteId: m.clienteId, clienteNome: m.clienteNome, novo: 0, velho: 0, movs: [] };
    const delta = m.acao === 'saida' ? m.quantidade : -m.quantidade;
    if(m.tipo === 'Novo') mapa[m.clienteId].novo += delta;
    else mapa[m.clienteId].velho += delta;
    mapa[m.clienteId].movs.push(m);
  });
  const lista = document.getElementById('comodato-geral-lista');
  const totalEl = document.getElementById('comodato-geral-total');
  const clientes = Object.values(mapa).filter(c => c.novo !== 0 || c.velho !== 0);
  if(totalEl) totalEl.textContent = `${clientes.length} clientes`;
  if(!lista) return;
  if(!clientes.length){ lista.innerHTML = '<div class="empty-list">Nenhum cliente com garrafões em comodato.</div>'; return; }
  // Verifica alerta de 60 dias para cada cliente
  const hoje = new Date();
  lista.innerHTML = clientes.sort((a,b)=>a.clienteNome.localeCompare(b.clienteNome)).map(c=>{
    const ultimoRetorno = c.movs.filter(m=>m.acao==='entrada').sort((a,b)=>b.data.localeCompare(a.data))[0];
    let alertaBaixoMov = false;
    const temSaldoPositivo = (c.novo + c.velho) > 0;
    if(temSaldoPositivo){
      if(!ultimoRetorno){
        const primeiraSaida = c.movs.filter(m=>m.acao==='saida').sort((a,b)=>a.data.localeCompare(b.data))[0];
        if(primeiraSaida){ const dias = Math.floor((hoje - new Date(primeiraSaida.data))/(1000*60*60*24)); alertaBaixoMov = dias > 60; }
      } else {
        const dias = Math.floor((hoje - new Date(ultimoRetorno.data))/(1000*60*60*24)); alertaBaixoMov = dias > 60;
      }
    }
    const alertaHtml = alertaBaixoMov ? `<span style="color:#b45309;font-size:0.8rem;font-weight:600;">⚠️ BAIXO MOVIMENTO</span>` : '';
    const fmtSaldo = (val) => val < 0 ? `<span style="color:#7c3aed;font-weight:700;">${val} (Crédito)</span>` : val;
    const totalSaldo = c.novo + c.velho;
    const totalHtml = totalSaldo < 0 ? `<span style="color:#7c3aed;font-weight:700;">${totalSaldo} (Crédito do Cliente)</span>` : totalSaldo;
    return `<article class="entity-item"><div class="row-head"><div><h4 class="entity-name">👤 ${esc(c.clienteNome)} ${alertaHtml}</h4><p class="entity-meta">🏺 Novos: ${fmtSaldo(c.novo)} | Velhos: ${fmtSaldo(c.velho)} | Total: ${totalHtml}</p></div></div></article>`;
  }).join('');
}


/* ========== DOCUMENTOS / ALVARÁS v1.7.1 - ESCADA DE PRIORIDADES ========== */

function resetDocumentoForm(){
  const f = document.getElementById('documento-form');
  if(f) f.reset();
  document.getElementById('documento-id').value = '';
  if(document.getElementById('documento-nivel')) document.getElementById('documento-nivel').value = '1';
  document.getElementById('btn-salvar-documento').textContent = 'Salvar Documento';
}

function getDocStatusEscada(dataVencimento){
  if(!dataVencimento) return { cor: '#94a3b8', label: 'Sem vencimento', tipo: 'sem_data' };
  const hoje = new Date(); hoje.setHours(0,0,0,0);
  const venc = new Date(dataVencimento + 'T00:00:00');
  const diff = Math.floor((venc - hoje) / (1000*60*60*24));
  if(diff < 0) return { cor: '#ef4444', label: `VENCIDO há ${Math.abs(diff)} dia(s)`, tipo: 'vencido', diff };
  if(diff <= 30) return { cor: '#f59e0b', label: `Vence em ${diff} dia(s)`, tipo: 'alerta', diff };
  return { cor: '#22c55e', label: `Em dia (${diff}d)`, tipo: 'ok', diff };
}

async function abrirDocumentosEscada(){
  await renderEscadaDocumentos();
  const form = document.getElementById('documento-form');
  if(form){
    form.onsubmit = async(e)=>{
      e.preventDefault();
      const idVal = document.getElementById('documento-id').value.trim();
      const nome = document.getElementById('documento-nome').value.trim();
      const nivel = Number(document.getElementById('documento-nivel').value || 1);
      const dataAtualizacao = document.getElementById('documento-data-atualizacao').value;
      const dataVencimento = document.getElementById('documento-data-vencimento').value;
      const observacao = document.getElementById('documento-observacao').value.trim();
      if(!nome) return alert('Informe o nome do documento.');
      const isNovo = !idVal;
      const obj = {
        id: idVal ? Number(idVal) : idGen(),
        nome, nivel, dataAtualizacao, dataVencimento, observacao,
        updatedAt: new Date().toISOString()
      };
      const tx = db.transaction('documentos_escada','readwrite');
      tx.objectStore('documentos_escada').put(obj);
      await txToPromise(tx);
      const acao = isNovo ? 'NOVO DOCUMENTO CADASTRADO' : 'DOCUMENTO ATUALIZADO';
      const statusInfo = getDocStatusEscada(dataVencimento);
      await enviarNotificacaoTelegram(
        `📋 ${acao}\n📄 Nome: ${nome}\n🔢 Nível: ${nivel}${nivel===1?' (Topo - Principal)':''}\n📅 Vencimento: ${dataVencimento ? formatDateBR(dataVencimento) : 'Não definido'}\n🟢 Status: ${statusInfo.label}${observacao ? '\n📝 Obs: ' + observacao : ''}`
      );
      await verificarEAlertarDocumento(obj);
      resetDocumentoForm();
      await renderEscadaDocumentos();
    };
  }
  const btnCancelar = document.getElementById('btn-cancelar-documento');
  if(btnCancelar) btnCancelar.onclick = ()=> resetDocumentoForm();
}

async function renderEscadaDocumentos(){
  const todos = await fetchAllSorted('documentos_escada', 'nivel');
  const container = document.getElementById('documentos-escada-container');
  const totalEl = document.getElementById('documentos-total');
  if(totalEl) totalEl.textContent = `${todos.length} documentos`;
  if(!container) return;
  if(!todos.length){
    container.innerHTML = '<div class="empty-list">Nenhum documento cadastrado. Adicione o primeiro acima. Comece pelo Nível 1 (Alvará Principal).</div>';
    return;
  }
  const temVencidoNaBase = todos.some(d => d.nivel > 1 && getDocStatusEscada(d.dataVencimento).tipo === 'vencido');
  let html = '';
  todos.forEach((doc, idx)=>{
    const status = getDocStatusEscada(doc.dataVencimento);
    let statusFinal = status;
    if(doc.nivel === 1 && status.tipo === 'ok' && temVencidoNaBase){
      statusFinal = { cor: '#f59e0b', label: '⚠️ BASE COMPROMETIDA', tipo: 'risco_cascata' };
    }
    const marginLeft = (doc.nivel - 1) * 16;
    html += `
      <div style="margin-bottom:10px;margin-left:${marginLeft}px;">
        <div style="border:2px solid ${statusFinal.cor};border-radius:12px;padding:12px 16px;background:#fff;box-shadow:0 1px 4px rgba(0,0,0,0.06);">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:6px;">
            <div>
              <div style="font-weight:700;font-size:0.95rem;color:#1e293b;">${doc.nivel === 1 ? '🏆 ' : `${doc.nivel}. `}${esc(doc.nome)}</div>
              ${doc.dataAtualizacao ? `<div style="font-size:0.78rem;color:#64748b;">Atualizado: ${formatDateBR(doc.dataAtualizacao)}</div>` : ''}
              ${doc.dataVencimento ? `<div style="font-size:0.78rem;color:#64748b;">Vence: ${formatDateBR(doc.dataVencimento)}</div>` : ''}
              ${doc.observacao ? `<div style="font-size:0.78rem;color:#94a3b8;margin-top:2px;">${esc(doc.observacao)}</div>` : ''}
            </div>
            <div style="text-align:right;">
              <span style="display:inline-block;padding:3px 10px;border-radius:20px;background:${statusFinal.cor};color:#fff;font-size:0.78rem;font-weight:700;">${statusFinal.label}</span>
              <div style="margin-top:6px;display:flex;gap:6px;justify-content:flex-end;">
                <button class="btn-small js-esc-edit" data-id="${doc.id}" type="button" style="font-size:0.75rem;padding:3px 8px;">Editar</button>
                <button class="btn-danger js-esc-delete" data-id="${doc.id}" type="button" style="font-size:0.75rem;padding:3px 8px;">Excluir</button>
              </div>
            </div>
          </div>
        </div>
        ${idx < todos.length - 1 ? '<div style="text-align:center;color:#cbd5e1;font-size:1.2rem;line-height:1;">↓</div>' : ''}
      </div>`;
  });
  container.innerHTML = html;
  container.querySelectorAll('.js-esc-edit').forEach(btn=>{
    btn.addEventListener('click', async()=>{
      const id = Number(btn.dataset.id);
      const doc = await reqToPromise(getStore('documentos_escada').get(id));
      if(!doc) return;
      document.getElementById('documento-id').value = doc.id;
      document.getElementById('documento-nome').value = doc.nome || '';
      document.getElementById('documento-nivel').value = doc.nivel || 1;
      document.getElementById('documento-data-atualizacao').value = doc.dataAtualizacao || '';
      document.getElementById('documento-data-vencimento').value = doc.dataVencimento || '';
      document.getElementById('documento-observacao').value = doc.observacao || '';
      document.getElementById('btn-salvar-documento').textContent = 'Atualizar Documento';
      document.getElementById('documento-nome').focus();
    });
  });
  container.querySelectorAll('.js-esc-delete').forEach(btn=>{
    btn.addEventListener('click', async()=>{
      const id = Number(btn.dataset.id);
      const doc = await reqToPromise(getStore('documentos_escada').get(id));
      if(!doc) return;
      if(!confirm(`Excluir "${doc.nome}" (Nível ${doc.nivel})?`)) return;
      const tx = db.transaction('documentos_escada','readwrite');
      tx.objectStore('documentos_escada').delete(id);
      await txToPromise(tx);
      await enviarNotificacaoTelegram(`🗑️ DOCUMENTO EXCLUÍDO\n📄 Nome: ${doc.nome}\n🔢 Nível: ${doc.nivel}`);
      await renderEscadaDocumentos();
    });
  });
}

async function verificarEAlertarDocumento(doc){
  const status = getDocStatusEscada(doc.dataVencimento);
  if(status.tipo === 'vencido'){
    await enviarNotificacaoTelegram(
      `🔴 ALERTA: DOCUMENTO VENCIDO!\n📄 ${doc.nome}\n🔢 Nível: ${doc.nivel}${doc.nivel===1?' (Topo - Principal)':''}\n📅 Vencido em: ${formatDateBR(doc.dataVencimento)}\n⚠️ ${doc.nivel > 1 ? 'Isso coloca o Alvará Principal em risco!' : 'O documento principal está vencido!'}`
    );
  } else if(status.tipo === 'alerta'){
    await enviarNotificacaoTelegram(
      `🟡 ALERTA: VENCIMENTO PRÓXIMO!\n📄 ${doc.nome}\n🔢 Nível: ${doc.nivel}${doc.nivel===1?' (Topo - Principal)':''}\n📅 Vence em: ${formatDateBR(doc.dataVencimento)} (${status.label})\n⚠️ Renove antes do prazo!`
    );
  }
}

async function verificarEscadaVencimentos(){
  try {
    const todos = await fetchAllSorted('documentos_escada', 'nivel');
    const temVencidoNaBase = todos.some(d => d.nivel > 1 && getDocStatusEscada(d.dataVencimento).tipo === 'vencido');
    for(const doc of todos){
      const status = getDocStatusEscada(doc.dataVencimento);
      if(status.tipo === 'vencido' || status.tipo === 'alerta'){
        const riscoAlvara = temVencidoNaBase ? '\n🚨 O Alvará Principal (Nível 1) está em RISCO!' : '';
        await enviarNotificacaoTelegram(
          `⚠️ ALERTA DIÁRIO: O documento "${doc.nome}" (Nível ${doc.nivel}) ${status.tipo === 'vencido' ? 'está VENCIDO' : `vence em ${status.diff} dia(s)`}. Isso coloca o Alvará Principal em risco!${riscoAlvara}`
        );
      }
    }
  } catch(e){ console.error('Erro ao verificar escada de vencimentos:', e); }
}

/* ========== FÉRIAS / 13º / EXTRAS v2.2 ========== */
function resetFeriasForm(){
  const f=document.getElementById('ferias-form');
  if(f) f.reset();
  setTodayIfEmpty('ferias-data');
}

async function carregarFuncionariosFeriasSelect(){
  const sel=document.getElementById('ferias-funcionario-id');
  if(!sel) return;
  const funcs=await fetchAllSorted('funcionarios');
  sel.innerHTML='<option value="">Selecione o funcionário...</option>'+funcs.map(f=>`<option value="${f.id}">${esc(f.nome)}</option>`).join('');
}

async function renderFeriasHistorico(){
  const lista=document.getElementById('ferias-lista');
  if(!lista) return;
  const items=await fetchAllSorted('folha_pagamento','data',true);
  const especiais=items.filter(x=>x.tipoEspecial);
  if(!especiais.length){ lista.innerHTML='<div class="empty-list">Nenhum pagamento especial registrado.</div>'; return; }
  lista.innerHTML=especiais.map(x=>`<article class="entity-item"><div class="row-head"><div><h4 class="entity-name">${esc(x.funcionarioNome)}</h4><p class="entity-meta">${esc(x.tipoEspecial)} | Período: ${esc(x.mesReferencia||'-')}<br>Valor: <strong>${moneyBR(x.totalLiquido)}</strong> | Gaveta: ${esc(x.gavetaOrigem)} | Data: ${formatDateBR(x.data)}</p></div></div></article>`).join('');
}

async function salvarPagamentoFerias(event){
  event.preventDefault();
  const funcId=Number(document.getElementById('ferias-funcionario-id').value);
  const tipo=document.getElementById('ferias-tipo').value;
  const periodo=document.getElementById('ferias-periodo').value.trim();
  const valor=Number(document.getElementById('ferias-valor').value||0);
  const gaveta=document.getElementById('ferias-gaveta').value;
  const data=document.getElementById('ferias-data').value;
  if(!funcId||!tipo||!periodo||valor<=0||!data) return alert('Preencha todos os campos.');
  const func=await reqToPromise(getStore('funcionarios').get(funcId));
  if(!func) return alert('Funcionário não encontrado.');
  const pagId=idGen();
  const tx=db.transaction(['folha_pagamento','financeiro_lancamentos'],'readwrite');
  tx.objectStore('folha_pagamento').put({
    id:pagId, funcionarioId:funcId, funcionarioNome:func.nome,
    salarioBase:0, adicionais:valor, descontos:0, totalLiquido:valor,
    data, mesReferencia:periodo, anoReferencia:new Date(data).getFullYear(),
    gavetaOrigem:gaveta, tipoEspecial:tipo, updatedAt:new Date().toISOString()
  });
  tx.objectStore('financeiro_lancamentos').put({
    id:idGen(), data, tipo:'saida', valor,
    descricao:`${tipo}: ${func.nome} (${periodo})`,
    tipoCusto:'Folha de Pagamento', tipoCustoId:0,
    formaPagamento:gaveta, gaveta, origem:'ferias_especial',
    referenciaId:pagId, updatedAt:new Date().toISOString()
  });
  await txToPromise(tx);
  await enviarNotificacaoTelegram(`⚠️ PAGAMENTO REALIZADO\nTipo: ${tipo}\nFavorecido: ${func.nome}\nPeríodo: ${periodo}\nValor: ${moneyBR(valor)}\nGaveta: ${gaveta}`);
  await atualizarResumoFinanceiro();
  await renderFeriasHistorico();
  resetFeriasForm();
  alert(`✅ ${tipo} de ${func.nome} registrado com sucesso!`);
}

/* ========== MÃO DE OBRA AVULSA v2.2 ========== */
function resetAvulsoForm(){
  const f=document.getElementById('avulso-form');
  if(f) f.reset();
  setTodayIfEmpty('avulso-data');
}

async function renderAvulsoHistorico(){
  const lista=document.getElementById('avulso-lista');
  if(!lista) return;
  const items=await fetchAllSorted('financeiro_lancamentos','data',true);
  const avulsos=items.filter(x=>x.origem==='avulso');
  if(!avulsos.length){ lista.innerHTML='<div class="empty-list">Nenhum pagamento avulso registrado.</div>'; return; }
  lista.innerHTML=avulsos.map(x=>`<article class="entity-item"><div class="row-head"><div><h4 class="entity-name">${esc(x.descricao)}</h4><p class="entity-meta">Valor: <strong>${moneyBR(x.valor)}</strong> | Gaveta: ${esc(x.gaveta)} | Data: ${formatDateBR(x.data)}${x.observacao?`<br>Obs: ${esc(x.observacao)}`:''}</p></div></div></article>`).join('');
}

async function salvarPagamentoAvulso(event){
  event.preventDefault();
  const nome=document.getElementById('avulso-nome').value.trim();
  const valor=Number(document.getElementById('avulso-valor').value||0);
  const gaveta=document.getElementById('avulso-gaveta').value;
  const data=document.getElementById('avulso-data').value;
  const obs=document.getElementById('avulso-obs').value.trim();
  if(!nome||valor<=0||!data) return alert('Preencha todos os campos obrigatórios.');
  const tx=db.transaction('financeiro_lancamentos','readwrite');
  tx.objectStore('financeiro_lancamentos').put({
    id:idGen(), data, tipo:'saida', valor,
    descricao:`Avulso: ${nome}`,
    tipoCusto:'Mão de Obra Avulsa', tipoCustoId:0,
    formaPagamento:gaveta, gaveta, origem:'avulso',
    observacao:obs, updatedAt:new Date().toISOString()
  });
  await txToPromise(tx);
  await enviarNotificacaoTelegram(`⚠️ PAGAMENTO REALIZADO\nTipo: Mão de Obra Avulsa\nFavorecido: ${nome}\nValor: ${moneyBR(valor)}\nGaveta: ${gaveta}${obs?`\nObs: ${obs}`:''}`);
  await atualizarResumoFinanceiro();
  await renderAvulsoHistorico();
  resetAvulsoForm();
  alert(`✅ Pagamento avulso para "${nome}" registrado com sucesso!`);
}

/* ========== BENS E PATRIMÔNIO v2.4 ========== */
function togglePatrimonioForma(){
  const forma=document.getElementById('patrimonio-forma')?.value;
  const parcelasField=document.getElementById('patrimonio-parcelas-field');
  if(parcelasField){ parcelasField.classList.toggle('hidden', forma!=='parcelado'); }
}

function resetPatrimonioForm(){
  const f=document.getElementById('patrimonio-form');
  if(f) f.reset();
  const idField=document.getElementById('patrimonio-id');
  if(idField) idField.value='';
  const parcelasField=document.getElementById('patrimonio-parcelas-field');
  if(parcelasField) parcelasField.classList.add('hidden');
  const btnSalvar=document.getElementById('btn-salvar-patrimonio');
  if(btnSalvar) btnSalvar.textContent='Registrar Bem';
  setTodayIfEmpty('patrimonio-data');
}

async function editarPatrimonio(id){
  const bem=await reqToPromise(getStore('patrimonio_bens').get(Number(id)));
  if(!bem) return;
  const idField=document.getElementById('patrimonio-id');
  if(idField) idField.value=bem.id;
  document.getElementById('patrimonio-nome').value=bem.nome||'';
  document.getElementById('patrimonio-categoria').value=bem.categoria||'Equipamento';
  document.getElementById('patrimonio-valor').value=bem.valor||0;
  document.getElementById('patrimonio-data').value=bem.data||'';
  document.getElementById('patrimonio-forma').value=bem.forma||'quitado';
  togglePatrimonioForma();
  if(bem.parcelas && document.getElementById('patrimonio-parcelas')){
    document.getElementById('patrimonio-parcelas').value=bem.parcelas;
  }
  if(document.getElementById('patrimonio-obs')) document.getElementById('patrimonio-obs').value=bem.obs||'';
  const btnSalvar=document.getElementById('btn-salvar-patrimonio');
  if(btnSalvar) btnSalvar.textContent='Atualizar Bem';
  document.getElementById('patrimonio-nome').focus();
}

async function excluirPatrimonio(id){
  const bem=await reqToPromise(getStore('patrimonio_bens').get(Number(id)));
  if(!bem) return;
  const msg=bem.forma==='parcelado'
    ? `Tem certeza que deseja excluir "${bem.nome}"?\nIsso também removerá todas as parcelas vinculadas no Contas a Pagar.`
    : `Tem certeza que deseja excluir "${bem.nome}"?`;
  if(!confirm(msg)) return;
  // Remove bem e parcelas vinculadas
  const todasContas=await reqToPromise(getStore('contas_pagar').getAll());
  const parcelasVinculadas=todasContas.filter(c=>c.patrimonioId===bem.id);
  const stores=parcelasVinculadas.length>0?['patrimonio_bens','contas_pagar']:['patrimonio_bens'];
  const tx=db.transaction(stores,'readwrite');
  tx.objectStore('patrimonio_bens').delete(bem.id);
  if(parcelasVinculadas.length>0){
    parcelasVinculadas.forEach(p=>tx.objectStore('contas_pagar').delete(p.id));
  }
  await txToPromise(tx);
  await renderPatrimonio();
  if(parcelasVinculadas.length>0){
    alert(`✅ "${bem.nome}" excluído.\n${parcelasVinculadas.length} parcela(s) removida(s) do Contas a Pagar.`);
  }
}

async function renderPatrimonio(){
  const bens=await fetchAllSorted('patrimonio_bens','data',true);
  const lista=document.getElementById('patrimonio-lista');
  const resumo=document.getElementById('patrimonio-inventario-resumo');
  const totalValor=bens.reduce((s,b)=>s+Number(b.valor||0),0);
  const totalQuitados=bens.filter(b=>b.forma==='quitado').length;
  const totalParcelados=bens.filter(b=>b.forma==='parcelado').length;
  if(resumo){
    resumo.innerHTML=`Total de Bens: <strong>${bens.length}</strong> &nbsp;|&nbsp; Valor Total: <strong>${moneyBR(totalValor)}</strong> &nbsp;|&nbsp; Quitados: <strong>${totalQuitados}</strong> &nbsp;|&nbsp; Parcelados: <strong>${totalParcelados}</strong>`;
  }
  if(!lista) return;
  if(!bens.length){ lista.innerHTML='<div class="empty-list">Nenhum bem cadastrado ainda.</div>'; return; }
  lista.innerHTML=bens.map(b=>{
    const statusBadge=b.forma==='quitado'
      ? '<span style="color:#16a34a;font-weight:bold;">✅ Quitado</span>'
      : '<span style="color:#d97706;font-weight:bold;">📋 Parcelado</span>';
    return `<article class="entity-item"><div class="row-head"><div><h4 class="entity-name">${esc(b.nome)}</h4><p class="entity-meta">Categoria: ${esc(b.categoria)} | Valor: <strong>${moneyBR(b.valor)}</strong> | Data: ${formatDateBR(b.data)}<br>Status: ${statusBadge}${b.parcelas?` | ${b.parcelas}x parcelas de ${moneyBR(b.valor/b.parcelas)}`:''}${b.obs?`<br>Obs: ${esc(b.obs)}`:''}</p></div><div class="row-actions"><button class="btn-small js-edit-patrimonio" data-id="${b.id}" type="button">Editar</button><button class="btn-danger js-del-patrimonio" data-id="${b.id}" type="button">Excluir</button></div></div></article>`;
  }).join('');
  lista.querySelectorAll('.js-edit-patrimonio').forEach(btn=>{
    btn.addEventListener('click',()=>editarPatrimonio(Number(btn.dataset.id)));
  });
  lista.querySelectorAll('.js-del-patrimonio').forEach(btn=>{
    btn.addEventListener('click',()=>excluirPatrimonio(Number(btn.dataset.id)));
  });
}

async function salvarPatrimonio(event){
  event.preventDefault();
  const idVal=document.getElementById('patrimonio-id')?.value?.trim();
  const nome=document.getElementById('patrimonio-nome').value.trim();
  const categoria=document.getElementById('patrimonio-categoria').value;
  const valor=Number(document.getElementById('patrimonio-valor').value||0);
  const data=document.getElementById('patrimonio-data').value;
  const forma=document.getElementById('patrimonio-forma').value;
  const parcelas=forma==='parcelado'?Number(document.getElementById('patrimonio-parcelas').value||12):null;
  const obs=document.getElementById('patrimonio-obs').value.trim();
  if(!nome||valor<=0||!data) return alert('Preencha todos os campos obrigatórios.');
  const isEdicao=!!idVal;
  const bemId=isEdicao?Number(idVal):idGen();
  const tx=db.transaction(['patrimonio_bens','contas_pagar'],'readwrite');
  tx.objectStore('patrimonio_bens').put({
    id:bemId, nome, categoria, valor, data, forma, parcelas, obs,
    updatedAt:new Date().toISOString()
  });
  if(!isEdicao && forma==='parcelado' && parcelas>=2){
    const valorParcela=valor/parcelas;
    const dataBase=new Date(data+'T12:00:00');
    for(let i=1;i<=parcelas;i++){
      const venc=new Date(dataBase);
      venc.setMonth(venc.getMonth()+i);
      const vencStr=venc.toISOString().slice(0,10);
      tx.objectStore('contas_pagar').put({
        id:idGen()+i, fornecedorNome:nome, descricao:`${nome} — Parcela ${i}/${parcelas}`,
        tipoCusto:'Patrimônio', valor:valorParcela, dataVencimento:vencStr,
        status:'Em Aberto', saldoRestante:valorParcela, origem:'patrimonio', patrimonioId:bemId,
        updatedAt:new Date().toISOString()
      });
    }
  }
  await txToPromise(tx);
  const statusTxt=forma==='quitado'?'Quitado':`Parcelado (${parcelas}x de ${moneyBR(valor/parcelas)})`;
  if(!isEdicao){
    await enviarNotificacaoTelegram(`🏗️ PATRIMÔNIO REGISTRADO\nItem: ${nome}\nCategoria: ${categoria}\nValor: ${moneyBR(valor)}\nStatus: ${statusTxt}${obs?`\nObs: ${obs}`:''}`);
  } else {
    await enviarNotificacaoTelegram(`✏️ PATRIMÔNIO ATUALIZADO\nItem: ${nome}\nValor: ${moneyBR(valor)}\nStatus: ${statusTxt}`);
  }
  await renderPatrimonio();
  resetPatrimonioForm();
  alert(isEdicao?`✅ "${nome}" atualizado com sucesso!`:`✅ "${nome}" registrado com sucesso!${forma==='parcelado'?`\n${parcelas} parcelas criadas no Contas a Pagar.`:''}`);
}

/* ========== ENGENHARIA DE CUSTOS v2.7 ========== */
async function renderEngenhariaCustos(){
  const lista = document.getElementById('engenharia-custos-lista');
  if(!lista) return;
  lista.innerHTML = '<div class="empty-list">Calculando custos...</div>';

  try {
    const produtos = await fetchAllSorted('produtos');
    const insumos = await fetchAllSorted('insumos');
    const compras = await fetchAllSorted('compras');
    const mapaInsumos = new Map(insumos.map(i => [i.id, i]));

    /* Montar mapa de último preço de compra por insumo */
    const ultimoPrecoInsumo = new Map();
    /* compras já vem ordenada por updatedAt desc, mas vamos ordenar por data para pegar a mais recente */
    const comprasOrdenadas = [...compras].sort((a,b) => (b.data||'').localeCompare(a.data||''));
    comprasOrdenadas.forEach(c => {
      if(c.itemTipo === 'insumo' && !ultimoPrecoInsumo.has(c.itemId)){
        ultimoPrecoInsumo.set(c.itemId, { preco: Number(c.precoUnitario||0), data: c.data, fornecedor: c.fornecedorNome||'' });
      }
    });
    /* Também pegar último preço de compra de produtos (para produtos comprados prontos) */
    const ultimoPrecoProduto = new Map();
    comprasOrdenadas.forEach(c => {
      if(c.itemTipo === 'produto' && !ultimoPrecoProduto.has(c.itemId)){
        ultimoPrecoProduto.set(c.itemId, { preco: Number(c.precoUnitario||0), data: c.data, fornecedor: c.fornecedorNome||'' });
      }
    });

    /* Calcular custo unitário de cada produto */
    const analises = [];
    for(const prod of produtos){
      const precoVenda = Number(prod.precoVenda || 0);
      let custoUnitario = 0;
      let temReceita = false;
      const detalhesInsumos = [];

      if(prod.receita && prod.receita.length > 0){
        temReceita = true;
        for(const r of prod.receita){
          const insumo = mapaInsumos.get(r.insumoId);
          const nomeInsumo = insumo ? insumo.nome : 'Insumo removido';
          const qtdPorUnidade = Number(r.quantidade || 0);
          const compraInfo = ultimoPrecoInsumo.get(r.insumoId);
          const precoInsumo = compraInfo ? compraInfo.preco : 0;
          const custoInsumo = qtdPorUnidade * precoInsumo;
          custoUnitario += custoInsumo;
          detalhesInsumos.push({
            nome: nomeInsumo,
            qtd: qtdPorUnidade,
            precoCompra: precoInsumo,
            custoTotal: custoInsumo,
            fornecedor: compraInfo ? compraInfo.fornecedor : 'N/A',
            dataCompra: compraInfo ? compraInfo.data : 'N/A'
          });
        }
      } else {
        /* Produto sem receita: usar último preço de compra como custo */
        const compraInfo = ultimoPrecoProduto.get(prod.id);
        if(compraInfo){
          custoUnitario = compraInfo.preco;
          detalhesInsumos.push({
            nome: 'Compra direta',
            qtd: 1,
            precoCompra: compraInfo.preco,
            custoTotal: compraInfo.preco,
            fornecedor: compraInfo.fornecedor,
            dataCompra: compraInfo.data
          });
        }
      }

      const margem = precoVenda > 0 ? ((precoVenda - custoUnitario) / precoVenda) * 100 : 0;
      const lucroUnitario = precoVenda - custoUnitario;

      analises.push({
        id: prod.id,
        nome: prod.nome,
        precoVenda,
        custoUnitario,
        lucroUnitario,
        margem,
        temReceita,
        detalhesInsumos,
        estoque: currentStock(prod)
      });
    }

    if(!analises.length){
      lista.innerHTML = '<div class="empty-list">Nenhum produto cadastrado.</div>';
      return;
    }

    /* Identificar maior e menor margem */
    const margens = analises.map(a => a.margem);
    const maiorMargem = Math.max(...margens);
    const menorMargem = Math.min(...margens);

    /* Gerar HTML */
    let html = '';
    for(const a of analises){
      let cor, bgCor, label, icone;
      if(a.margem === maiorMargem && analises.length > 1){
        cor = '#166534'; bgCor = '#dcfce7'; label = '🟢 Produto mais rentável'; icone = '🏆';
      } else if(a.margem === menorMargem && analises.length > 1){
        cor = '#991b1b'; bgCor = '#fee2e2'; label = '🔴 Revisar custos/preço'; icone = '⚠️';
      } else if(a.margem < 20){
        cor = '#854d0e'; bgCor = '#fef9c3'; label = '🟡 Margem baixa (< 20%)'; icone = '⚡';
      } else {
        cor = '#1e3a5f'; bgCor = '#f0f4ff'; label = ''; icone = '📦';
      }

      let insumosHtml = '';
      if(a.detalhesInsumos.length > 0){
        insumosHtml = '<div style="margin-top:8px;padding:8px;background:#f8fafc;border-radius:6px;font-size:0.82rem;">';
        insumosHtml += '<strong>Composição de Custo:</strong><br>';
        a.detalhesInsumos.forEach(d => {
          insumosHtml += `<span style="color:#555;">• ${esc(d.nome)}: ${d.qtd} x ${moneyBR(d.precoCompra)} = <strong>${moneyBR(d.custoTotal)}</strong></span><br>`;
        });
        insumosHtml += '</div>';
      }

      html += `<article class="entity-item" style="border-left:4px solid ${cor};background:${bgCor};margin-bottom:10px;padding:12px;border-radius:8px;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:8px;">
          <div style="flex:1;min-width:200px;">
            <h4 style="margin:0;color:${cor};font-size:1.05rem;">${icone} ${esc(a.nome)}</h4>
            ${label ? `<span style="display:inline-block;margin-top:4px;padding:2px 8px;border-radius:4px;font-size:0.78rem;font-weight:bold;background:${cor};color:white;">${label}</span>` : ''}
          </div>
          <div style="text-align:right;min-width:160px;">
            <div style="font-size:0.85rem;color:#555;">Preço Venda: <strong style="color:#1e3a5f;">${moneyBR(a.precoVenda)}</strong></div>
            <div style="font-size:0.85rem;color:#555;">Custo Unit.: <strong style="color:#991b1b;">${moneyBR(a.custoUnitario)}</strong></div>
            <div style="font-size:0.85rem;color:#555;">Lucro Unit.: <strong style="color:${a.lucroUnitario >= 0 ? '#166534' : '#991b1b'};">${moneyBR(a.lucroUnitario)}</strong></div>
            <div style="font-size:1rem;font-weight:bold;color:${cor};margin-top:4px;">Margem: ${a.margem.toFixed(1)}%</div>
          </div>
        </div>
        ${insumosHtml}
        <div style="margin-top:6px;font-size:0.8rem;color:#888;">Estoque atual: ${a.estoque} | ${a.temReceita ? 'Com ficha técnica' : 'Sem ficha técnica (custo por compra direta)'}</div>
      </article>`;
    }

    lista.innerHTML = html;

  } catch(e){
    console.error('Erro ao renderizar Engenharia de Custos:', e);
    lista.innerHTML = '<div class="empty-list">Erro ao calcular custos. Verifique o console.</div>';
  }
}
