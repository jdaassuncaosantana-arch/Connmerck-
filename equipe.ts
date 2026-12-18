// Função "equipe": cria e gerencia contas de funcionário e TV. Só chefe (e RH para criar funcionário).
// Supabase > Edge Functions > Deploy a new function > nome: equipe > cole tudo > Deploy.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

const URL_ = Deno.env.get('SUPABASE_URL')!;
const admin = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Content-Type': 'application/json' };
const resp = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: CORS });

const FUNCOES = ['separador','embalador','entregador','motorista','conferente','expedicao','atendente','cadastro_lojas','moderador','suporte_lojista',
  'gerente','gerente_op','rh','dp','contabilidade','financeiro','aux_adm','comercial','marketing','atendimento','juridico','ti','compras','logistica'];
const digits = (s: unknown) => String(s ?? '').replace(/\D/g, '');
const slug = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const forte = (p: unknown) => { const t = String(p ?? ''); return t.length >= 8 && t.length <= 64 && /[A-Za-z]/.test(t) && /\d/.test(t) && !/\s/.test(t); };
const MSG_SENHA = 'A senha precisa ter 8 ou mais caracteres, com letras e números.';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const token = (req.headers.get('Authorization') || '').replace('Bearer ', '');
    const { data: u } = await admin.auth.getUser(token);
    if (!u?.user) return resp({ erro: 'Entre na sua conta.' }, 401);
    const { data: pap } = await admin.from('papeis').select('role').eq('uid', u.user.id).maybeSingle();
    const papel = pap?.role || '';
    const d = await req.json();

    // qualquer pessoa da equipe pergunta qual é a sua função (o app não lê a tabela de papéis)
    if (d.acao === 'quemSou') {
      const { data: st } = await admin.from('staff').select('id,data').eq('id', u.user.id).maybeSingle();
      const { data: tv } = await admin.from('tvs').select('id,data').eq('id', u.user.id).maybeSingle();
      if (!papel) return resp({ erro: 'Esta conta não é da equipe.' }, 403);
      if (st && st.data && st.data.ativo === false) return resp({ erro: 'Acesso pausado.' }, 403);
      if (tv && tv.data && tv.data.ativo === false) return resp({ erro: 'Acesso pausado.' }, 403);
      return resp({ uid: u.user.id, papel, nome: (st?.data?.nome || tv?.data?.nome || ''), email: u.user.email || '' });
    }

    // confere a senha de um superior sem trocar a sessão de quem está logado (senha de autorização)
    if (d.acao === 'conferirSenha') {
      if (!papel) return resp({ erro: 'Entre na sua conta.' }, 403);
      const email = d.superior === 'chefe' ? String(d.email || '') : digits(d.tel) + '@f.connmerck.app';
      const r = await fetch(URL_ + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { apikey: Deno.env.get('SUPABASE_ANON_KEY') || '', 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: String(d.senha || '') }) });
      return resp({ ok: r.ok });
    }

    if (d.acao === 'criarFuncionario') {
      if (!['chefe', 'rh', 'gerente', 'gerente_op'].includes(papel)) return resp({ erro: 'Seu perfil não cadastra funcionários.' }, 403);
      if (papel === 'gerente' && d.funcao === 'gerente') return resp({ erro: 'Só o CEO cadastra outro gerente geral.' }, 403);
      if (!FUNCOES.includes(d.funcao)) return resp({ erro: 'Função inválida.' }, 400);
      if (digits(d.tel).length < 10) return resp({ erro: 'WhatsApp inválido.' }, 400);
      if (!forte(d.pin)) return resp({ erro: MSG_SENHA }, 400);
      const { data: c, error } = await admin.auth.admin.createUser({ email: digits(d.tel) + '@f.connmerck.app', password: String(d.pin), email_confirm: true, user_metadata: { nome: String(d.nome || '').slice(0, 80) } });
      if (error || !c.user) return resp({ erro: 'Este WhatsApp já é de um funcionário.' }, 409);
      await admin.from('papeis').insert({ uid: c.user.id, role: d.funcao });
      await admin.from('staff').insert({ id: c.user.id, data: {
        nome: String(d.nome || '').slice(0, 80), tel: digits(d.tel), funcao: d.funcao, ativo: true, valor: Number(d.valor) || 0,
        nasc: d.nasc || '', entradaPrev: d.entradaPrev || '', almocoIni: d.almocoIni || '12:00', almocoMin: Number(d.almocoMin) || 60, criado: Date.now(),
      } });
      return resp({ uid: c.user.id });
    }

    if (papel !== 'chefe') return resp({ erro: 'Só o chefe pode fazer isto.' }, 403);

    if (d.acao === 'criarTV') {
      if (!d.nome || !forte(d.senha)) return resp({ erro: 'Nome e senha (8 ou mais caracteres, com letras e números).' }, 400);
      const { data: c, error } = await admin.auth.admin.createUser({ email: slug(d.nome) + '@tv.connmerck.app', password: String(d.senha), email_confirm: true });
      if (error || !c.user) return resp({ erro: 'Já existe uma TV com este nome.' }, 409);
      await admin.from('papeis').insert({ uid: c.user.id, role: 'tv' });
      await admin.from('tvs').insert({ id: c.user.id, data: { nome: String(d.nome).slice(0, 60), ativo: true, criado: Date.now() } });
      return resp({ uid: c.user.id });
    }
    if (d.acao === 'novaSenha') {
      if (!d.uid || !forte(d.pin)) return resp({ erro: MSG_SENHA }, 400);
      const { error } = await admin.auth.admin.updateUserById(d.uid, { password: String(d.pin) });
      return error ? resp({ erro: 'Não consegui trocar a senha.' }, 400) : resp({ ok: true });
    }
    if (d.acao === 'pausar') {
      if (!d.uid) return resp({ erro: 'Conta inválida.' }, 400);
      await admin.auth.admin.updateUserById(d.uid, { ban_duration: d.ativo ? 'none' : '87600h' });
      for (const t of ['staff', 'tvs']) {
        const { data: row } = await admin.from(t).select('data').eq('id', d.uid).maybeSingle();
        if (row) await admin.from(t).update({ data: { ...row.data, ativo: !!d.ativo } }).eq('id', d.uid);
      }
      return resp({ ok: true });
    }
    if (d.acao === 'remover') {
      if (!d.uid || d.uid === u.user.id) return resp({ erro: 'Conta inválida.' }, 400);
      await admin.auth.admin.deleteUser(d.uid);
      return resp({ ok: true });
    }
    return resp({ erro: 'Ação desconhecida.' }, 400);
  } catch (_e) {
    return resp({ erro: 'Algo deu errado. Tente de novo.' }, 500);
  }
});
