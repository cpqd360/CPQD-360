import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const byId = (id) => document.getElementById(id);
const authSection = byId("auth-section");
const feedback = byId("feedback");
const sessionStatus = byId("session-status");
let supabase = null;
let authSubscription = null;
let recoveryMode = new URL(location.href).searchParams.get("mode") === "recovery";

function report(message, isError = false) {
  feedback.textContent = message;
  feedback.style.color = isError ? "#a12622" : "#176b45";
}

function showSession(session) {
  const isSignedIn = Boolean(session);
  byId("login-form").hidden = isSignedIn || recoveryMode;
  byId("new-password-form").hidden = !recoveryMode;
  byId("sign-out-button").hidden = !isSignedIn;
  byId("check-profile-button").hidden = !isSignedIn;
  sessionStatus.textContent = isSignedIn
    ? `Sessão ativa: ${session.user.email}. A sessão é restaurada neste navegador.`
    : "Sem sessão ativa.";
}

function authErrorMessage(error) {
  switch (error?.code) {
    case "invalid_credentials":
      return "E-mail ou senha inválidos. Confira os dados da conta fictícia local.";
    case "email_not_confirmed":
      return "A conta ainda precisa ser confirmada no correio local da POC.";
    case "weak_password":
      return "Escolha uma senha com pelo menos 8 caracteres.";
    case "user_already_exists":
      return "Já existe uma conta de teste com esse e-mail. Tente entrar.";
    default:
      return "Não foi possível autenticar. Confira a conexão local e os dados informados.";
  }
}

async function functionErrorCode(error) {
  try {
    const response = error?.context;
    if (response && typeof response.json === "function") {
      const payload = await response.json();
      return payload?.error;
    }
  } catch {
    // The UI intentionally shows only a safe, friendly error.
  }
  return undefined;
}

async function checkProfile() {
  if (!supabase) return report("Conecte primeiro ao Supabase local.", true);
  const { data, error } = await supabase.functions.invoke("auth-poc-check", { method: "GET" });
  if (error) {
    byId("profile-result").hidden = true;
    const code = await functionErrorCode(error);
    const messages = {
      profile_not_found: "A conta entrou, mas ainda não tem perfil ou escopo associado. Provisione um perfil fictício pela ferramenta local da POC.",
      profile_inactive: "O perfil desta conta está inativo. O acesso foi bloqueado.",
      profile_scope_invalid: "O papel e o escopo do perfil são incompatíveis. O acesso foi bloqueado.",
      unauthenticated: "A sessão expirou ou não foi reconhecida. Entre novamente.",
      profile_lookup_failed: "Não foi possível consultar o perfil no banco local.",
    };
    report(messages[code] ?? "Não foi possível validar o perfil. Confirme se a Edge Function local está iniciada.", true);
    return;
  }

  byId("profile-result").textContent = JSON.stringify(data, null, 2);
  byId("profile-result").hidden = false;
  report(data.profile?.role === "restaurante"
    ? `Perfil ativo validado no escopo ${data.profile.scope}. Permissão de Admin Geral: não.`
    : "Perfil ativo e escopo validados pela Edge Function local.");
}

byId("connect-button").addEventListener("click", async () => {
  const url = byId("supabase-url").value.trim();
  const key = byId("supabase-key").value.trim();
  if (!url || !key) {
    report("Informe a URL e a chave publicável do Supabase local.", true);
    return;
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(url);
  } catch {
    report("Informe uma URL local válida.", true);
    return;
  }
  const localHost = ["127.0.0.1", "localhost"].includes(parsedUrl.hostname);
  if (!localHost || parsedUrl.protocol !== "http:" || parsedUrl.port !== "55421" ||
      parsedUrl.username || parsedUrl.password || parsedUrl.pathname !== "/" || parsedUrl.search || parsedUrl.hash) {
    report("A prova aceita somente http://127.0.0.1:55421 ou http://localhost:55421.", true);
    return;
  }

  try {
    const health = await fetch(`${parsedUrl.origin}/auth/v1/settings`, {
      headers: { apikey: key },
    });
    if (!health.ok) throw new Error("local_auth_unavailable");
    supabase = createClient(parsedUrl.origin, key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
    if (authSubscription) authSubscription.unsubscribe();
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    authSubscription = supabase.auth.onAuthStateChange((_event, session) => showSession(session)).data.subscription;
    authSection.hidden = false;
    showSession(data.session);
    report("Conexão com o Supabase local estabelecida.");
    if (recoveryMode) report("Defina a nova senha da conta fictícia local.");
    if (data.session && !recoveryMode) await checkProfile();
  } catch {
    supabase = null;
    report("Não foi possível conectar ao Supabase local. Confira se o stack está iniciado.", true);
  }
});

byId("login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!supabase) return report("Conecte primeiro ao Supabase local.", true);
  const { data, error } = await supabase.auth.signInWithPassword({
    email: byId("email").value.trim(),
    password: byId("password").value,
  });
  if (error) return report(authErrorMessage(error), true);
  showSession(data.session);
  byId("password").value = "";
  await checkProfile();
});

byId("signup-button").addEventListener("click", async () => {
  if (!supabase) return report("Conecte primeiro ao Supabase local.", true);
  const email = byId("email").value.trim();
  const password = byId("password").value;
  if (!email || password.length < 8) {
    return report("Informe um e-mail fictício e uma senha com pelo menos 8 caracteres.", true);
  }
  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error) return report(authErrorMessage(error), true);
  byId("password").value = "";
  if (!data.session) {
    return report("Conta fictícia criada. Verifique o correio local da POC para confirmar o cadastro.");
  }
  showSession(data.session);
  report("Conta fictícia criada no Supabase local. O perfil ainda precisa ser provisionado pela ferramenta local da POC.");
  await checkProfile();
});

byId("recover-button").addEventListener("click", async () => {
  if (!supabase) return report("Conecte primeiro ao Supabase local.", true);
  const email = byId("email").value.trim();
  if (!email) return report("Informe o e-mail da conta fictícia.", true);
  const redirectTo = new URL("./index.html?mode=recovery", location.href).href;
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
  report(error
    ? "Não foi possível solicitar a recuperação. Confira o endereço e o correio local da POC."
    : "Solicitação enviada. Abra a mensagem no correio local da POC.", Boolean(error));
});

byId("new-password-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!supabase) return report("Conecte primeiro ao Supabase local.", true);
  const { error } = await supabase.auth.updateUser({ password: byId("new-password").value });
  if (error) return report("Não foi possível atualizar a senha da conta fictícia.", true);
  byId("new-password").value = "";
  recoveryMode = false;
  showSession((await supabase.auth.getSession()).data.session);
  report("Senha da conta fictícia local atualizada.");
});

byId("check-profile-button").addEventListener("click", checkProfile);

byId("sign-out-button").addEventListener("click", async () => {
  const { error } = await supabase.auth.signOut();
  byId("profile-result").hidden = true;
  if (error) return report("Não foi possível encerrar a sessão local.", true);
  showSession(null);
  report("Sessão de teste encerrada neste navegador.");
});
