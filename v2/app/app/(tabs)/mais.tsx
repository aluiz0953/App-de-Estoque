import { router } from "expo-router";
import History from "lucide-react-native/icons/history";
import CircleHelp from "lucide-react-native/icons/circle-help";
import LogOut from "lucide-react-native/icons/log-out";
import UserRound from "lucide-react-native/icons/user-round";
import { useSession } from "@/data/context";
import { Screen, Panel, Note, Choice } from "@/theme/flows";
import { Actions } from "@/theme/controls";
import {
  Row,
  T,
  ui,
  s,
  useColors,
  themeOptions,
  setThemeChoice,
  useThemeChoice,
} from "@/theme/ui";
import { View } from "react-native";
export default function More() {
  const c = useColors();
  const theme = useThemeChoice();
  const { account, logout } = useSession();
  return (
    <Screen tab title="Mais" empty="Nenhuma opção disponível">
      <Panel>
        <Row onPress={() => router.push("/conta")}>
          <UserRound color={c.accent} />
          <View style={ui.grow}>
            <T v="strong">Minha conta</T>
            <Note>Seus dados, senha e equipe</Note>
          </View>
        </Row>
        <Row onPress={() => router.push("/historico")}>
          <History color={c.accent} />
          <View style={ui.grow}>
            <T v="strong">Histórico</T>
            <Note>Entradas e saídas por período e motivo</Note>
          </View>
        </Row>
        <Row onPress={() => router.push("/tutorial")}>
          <CircleHelp color={c.accent} />
          <View style={ui.grow}>
            <T v="strong">Como usar o app</T>
            <Note>Rever o tutorial de primeiro acesso</Note>
          </View>
        </Row>
        <Row
          last
          onPress={async () => {
            if (await logout()) router.replace("/login");
          }}
        >
          <LogOut color={c.accent} />
          <View style={ui.grow}>
            <T v="strong">Sair da conta</T>
            <Note>{account ? "Conectado como " + account : "Trocar de usuário"}</Note>
          </View>
        </Row>
      </Panel>
      <Panel>
        <View style={{ padding: s.lg, gap: s.md }}>
          <T v="strong">Aparência</T>
          <Note>Automático segue o tema do aparelho</Note>
          <Choice
            options={themeOptions}
            value={theme}
            select={setThemeChoice}
          />
        </View>
      </Panel>
      <Actions />
    </Screen>
  );
}
