import { Redirect } from "expo-router";
import { useSession } from "@/data/context";
export default function Index() {
  return <Redirect href={useSession().account ? "/hoje" : "/login"} />;
}
