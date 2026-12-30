import Svg, { Path, G, Rect, Ellipse, Circle } from "react-native-svg";
import { View } from "react-native";
import { s, useColors, ui, Logo, light, dark } from "./ui";
export function Garden() {
  const c = useColors();
  return (
    <View
      style={[
        ui.center,
        { height: s.art, backgroundColor: c.tint, overflow: "hidden" },
      ]}
    >
      <Svg
        width="100%"
        height="100%"
        viewBox="0 0 390 222"
        preserveAspectRatio="xMidYMax slice"
        style={{ position: "absolute" }}
      >
        {[false, true].map((left) => (
          <G
            key={String(left)}
            transform={
              left ? "translate(390 6) scale(-1 1)" : "translate(-10 24)"
            }
            fill={c.green}
          >
            <Path
              d="M-9 203 Q71 132 56 28 M26 159 Q25 116 1 90 M42 135 Q79 110 98 80 M14 177 Q67 157 100 155"
              fill="none"
              stroke={c.accent}
              strokeWidth="1.6"
            />
            <Path
              d="M56 40 Q31 27 46 0 Q65 18 56 40 M55 81 Q26 59 22 40 Q55 49 55 81 M54 97 Q56 53 83 41 Q84 74 54 97 M29 153 Q2 149 -8 119 Q22 123 29 153 M55 161 Q73 132 104 134 Q95 157 55 161"
              opacity=".52"
            />
            <G fill={c.pink} transform="translate(96 81) rotate(20)">
              {[0, 72, 144, 216, 288].map((a) => (
                <Ellipse
                  key={a}
                  cx="0"
                  cy="-9"
                  rx="6.5"
                  ry="10"
                  transform={"rotate(" + a + ")"}
                />
              ))}
              <Circle r="4" fill={light.surface} />
            </G>
            <Circle cx="24" cy="83" r="5" fill={c.pink} />
            <Circle cx="82" cy="118" r="3" fill={c.rose} />
          </G>
        ))}
        <Path d="M0 188 Q78 166 186 196 T390 178 V224H0Z" fill={c.surface} />
      </Svg>
      <Logo large />
    </View>
  );
}
const glass = [
  "#804434",
  "#7b233d",
  "#14788a",
  "#b77827",
  "#bf3653",
  "#a55b8f",
  "#9d6136",
];
export function Bottle({
  shape,
  big = false,
}: {
  shape: number;
  big?: boolean;
}) {
  const c = useColors(),
    w = big ? s.portrait : s.thumb,
    f = glass[shape];
  return (
    <Svg width={w} height={w} viewBox="0 0 64 64">
      <Ellipse cx="32" cy="58" rx="19" ry="3" fill={c.ink} opacity=".09" />
      {shape === 6 ? (
        <G>
          <Path d="M16 6H48L42 51H22Z" fill={f} />
          <Rect x="22" y="51" width="20" height="7" rx="2" fill={light.ink} />
        </G>
      ) : (
        <>
          <Rect x="26" y="12" width="12" height="11" fill={glass[3]} />
          {shape === 3 ? (
            <Circle cx="32" cy="10" r="8" fill={f} />
          ) : (
            <Rect
              x={shape === 1 ? 24 : 20}
              y="4"
              width={shape === 1 ? 16 : 24}
              height="12"
              rx={shape === 2 ? 6 : 2}
              fill={shape > 2 ? f : c === dark ? c.muted : light.ink}
            />
          )}
          <Path
            d={
              [
                "M15 22L25 18H39L49 22V54L45 58H19L15 54Z",
                "M23 18H41L46 24V56L42 58H22L18 56V24Z",
                "M22 17H42Q53 20 50 38L47 55Q32 61 17 55L14 38Q11 20 22 17",
                "M26 18H38C60 29 53 57 41 58H23C11 57 4 29 26 18",
                "M25 18H39C66 31 49 58 32 58S-2 31 25 18",
                "M26 18H38L54 35L39 57H25L10 35Z",
              ][shape]
            }
            fill={f}
          />
          <Path
            d="M22 25Q17 34 22 50"
            opacity=".36"
            stroke={light.surface}
            strokeWidth="3"
            fill="none"
            strokeLinecap="round"
          />
        </>
      )}
      <Rect
        x="24"
        y="30"
        width="16"
        height="12"
        rx="1"
        fill={light.warning[0]}
        opacity=".94"
      />
      <Path d="M27 35H37M29 38H35" stroke={f} strokeWidth="1.5" />
    </Svg>
  );
}
