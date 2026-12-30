import { useState } from "react";
import { View } from "react-native";
import { toLogin, useNetwork } from "@/data/context";
import { DEMO } from "@/data/config";
import { api } from "@/data/server";
import {
  register,
  signupProblem,
  PASSWORD_MIN,
  type Signup,
} from "@/data/account";
import { Note, Password } from "@/theme/flows";
import { Button, Input, Page, State, T, s } from "@/theme/ui";
const empty: Signup = {
  fullName: "",
  username: "",
  email: "",
  password: "",
  again: "",
};
export default function CreateAccount() {
  const { offline } = useNetwork();
  const [data, set] = useState(empty),
    [error, fail] = useState(""),
    [done, finish] = useState(false),
    [busy, work] = useState(false);
  const field = (name: keyof Signup) => ({
    value: data[name],
    onChangeText: (v: string) => set((d) => ({ ...d, [name]: v })),
  });
  async function send() {
    if (busy) return;
    const problem = offline
      ? "Sem conexão. Conecte-se à internet para criar a conta."
      : signupProblem(data);
    fail(problem);
    if (problem) return;
    work(true);
    try {
      await register(api, data);
      set(empty);
      finish(true);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      work(false);
    }
  }
  return (
    <Page login>
      <View
        style={{
          width: "100%",
          alignSelf: "center",
          maxWidth: s.form,
          padding: s.xl,
          gap: s.lg,
        }}
      >
        <T v="title">Criar conta</T>
        {DEMO ? (
          <State title="Indisponível na demonstração" />
        ) : done ? (
          <State
            title="Conta criada"
            body="Ela ainda não dá acesso. Peça para alguém da administração liberar e depois entre com seu usuário e senha."
          />
        ) : (
          <>
            <Input
              label="Nome"
              autoComplete="name"
              maxLength={100}
              {...field("fullName")}
            />
            <Input
              label="Usuário"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="username-new"
              maxLength={50}
              {...field("username")}
            />
            <Input
              label="E-mail"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              maxLength={100}
              {...field("email")}
            />
            <Password
              label="Senha"
              autoComplete="new-password"
              {...field("password")}
            />
            <Password
              label="Repita a senha"
              autoComplete="new-password"
              onSubmitEditing={send}
              {...field("again")}
            />
            <Note>Use pelo menos {PASSWORD_MIN} caracteres na senha.</Note>
            <Note error>{error}</Note>
            <Button
              title={busy ? "Criando…" : "Criar conta"}
              disabled={busy}
              onPress={send}
            />
          </>
        )}
        <Button
          secondary
          title="Voltar para entrar"
          disabled={busy}
          onPress={toLogin}
        />
      </View>
    </Page>
  );
}
