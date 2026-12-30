import React, { memo, type ReactNode, type ReactElement } from "react";
import { View } from "react-native";
import { FlashList } from "@shopify/flash-list";
import { ui, s, r, useColors } from "./tokens";

export type Body = (header: ReactNode, paddingBottom: number) => ReactElement;
const position = { disabled: true };
// FlashList v2 measures each type. Keep the geometry flexible for wrapped labels and large text.
export function feed<T>(
  data: readonly T[],
  keyExtractor: (item: T) => string,
  renderItem: (info: { item: T; index: number }) => ReactElement,
  footer?: ReactNode,
  getItemType?: (item: T) => string,
): Body {
  return (header, paddingBottom) => (
    <FlashList
      data={data}
      keyExtractor={keyExtractor}
      renderItem={renderItem}
      getItemType={getItemType}
      maintainVisibleContentPosition={position}
      keyboardShouldPersistTaps="handled"
      style={{ width: "100%", maxWidth: s.width, alignSelf: "center" }}
      contentContainerStyle={{
        paddingHorizontal: s.page,
        paddingTop: s.lg,
        paddingBottom,
      }}
      ListHeaderComponent={<>{header}</>}
      ListFooterComponent={
        footer ? <View style={{ marginTop: s.md }}>{footer}</View> : null
      }
    />
  );
}
export function Cell({
  first,
  last,
  children,
}: {
  first: boolean;
  last: boolean;
  children: ReactNode;
}) {
  const c = useColors();
  return (
    <View
      style={{
        backgroundColor: c.surface,
        paddingHorizontal: s.lg,
        borderTopLeftRadius: first ? r.panel : 0,
        borderTopRightRadius: first ? r.panel : 0,
        borderBottomRightRadius: last ? r.panel : 0,
        borderBottomLeftRadius: last ? r.panel : 0,
      }}
    >
      {children}
    </View>
  );
}
const RowContent = memo(function RowContent<T>({
  item,
  index,
  render,
}: {
  item: T;
  index: number;
  render: (item: T, index: number) => ReactNode;
}) {
  return <>{render(item, index)}</>;
}) as <T>(props: {
  item: T;
  index: number;
  render: (item: T, index: number) => ReactNode;
}) => ReactElement;
// Only long collections embedded between form controls need their own scroll surface.
export function InlineList<T>({
  items,
  id,
  children,
}: {
  items: T[];
  id: (item: T) => string;
  children: (item: T, index: number) => ReactNode;
}) {
  if (items.length <= 30)
    return (
      <>
        {items.map((item, index) => (
          <React.Fragment key={id(item)}>
            {children(item, index)}
          </React.Fragment>
        ))}
      </>
    );
  return (
    <View style={{ height: 420 }}>
      <FlashList
        nestedScrollEnabled
        keyboardShouldPersistTaps="handled"
        data={items}
        keyExtractor={id}
        maintainVisibleContentPosition={position}
        renderItem={({ item, index }) => (
          <RowContent item={item} index={index} render={children} />
        )}
      />
    </View>
  );
}
