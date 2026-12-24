import type { Element as SolidElement } from "solid-js";
import { PrimitivesPage } from "./PrimitivesPage";
import { ButtonPage } from "./ButtonPage";
import { TypographyPage } from "./TypographyPage";
import { FlexPage } from "./FlexPage";
import { SpacePage } from "./SpacePage";
import { DividerPage } from "./DividerPage";
import { BreadcrumbPage } from "./BreadcrumbPage";
import { TabsPage } from "./TabsPage";
import { CheckboxPage } from "./CheckboxPage";
import { InputPage } from "./InputPage";
import { RadioPage } from "./RadioPage";
import { SelectPage } from "./SelectPage";
import { SwitchPage } from "./SwitchPage";
import { CardPage } from "./CardPage";
import { StatisticPage } from "./StatisticPage";
import { TagPage } from "./TagPage";
import { AlertPage } from "./AlertPage";
import { ProgressPage } from "./ProgressPage";

export type Page = {
  key: string;
  title: string;
  group: string;
  description: string;
  content: () => SolidElement;
};

export type PageGroup = {
  label: string;
  pages: Page[];
};

export const pageGroups: PageGroup[] = [
  {
    label: "Primitives",
    pages: [
      {
        key: "primitives",
        title: "Built-in primitives",
        group: "Primitives",
        description:
          "The seven built-in nodes — view, text, button, input, image, scroll, overlay — that every @dui4/ui component is assembled from.",
        content: () => <PrimitivesPage />,
      },
    ],
  },
  {
    label: "General",
    pages: [
      {
        key: "button",
        title: "Button",
        group: "General",
        description:
          "Trigger actions with primary, default, dashed, text, and link styles across sizes and states.",
        content: () => <ButtonPage />,
      },
      {
        key: "typography",
        title: "Typography",
        group: "General",
        description: "Text hierarchy, semantic color types, emphasis, and links.",
        content: () => <TypographyPage />,
      },
    ],
  },
  {
    label: "Layout",
    pages: [
      {
        key: "flex",
        title: "Flex",
        group: "Layout",
        description: "Arrange items in rows or columns with gap, alignment, and justification.",
        content: () => <FlexPage />,
      },
      {
        key: "space",
        title: "Space",
        group: "Layout",
        description: "Set consistent spacing between inline or stacked elements.",
        content: () => <SpacePage />,
      },
      {
        key: "divider",
        title: "Divider",
        group: "Layout",
        description: "Separate content with horizontal or vertical lines, optionally with a label.",
        content: () => <DividerPage />,
      },
    ],
  },
  {
    label: "Navigation",
    pages: [
      {
        key: "breadcrumb",
        title: "Breadcrumb",
        group: "Navigation",
        description: "Show the current location within a hierarchy of levels.",
        content: () => <BreadcrumbPage />,
      },
      {
        key: "tabs",
        title: "Tabs",
        group: "Navigation",
        description:
          "Switch between local panels while keeping the surrounding page in place.",
        content: () => <TabsPage />,
      },
    ],
  },
  {
    label: "Data Entry",
    pages: [
      {
        key: "checkbox",
        title: "Checkbox",
        group: "Data Entry",
        description: "Select one or more options from a set.",
        content: () => <CheckboxPage />,
      },
      {
        key: "input",
        title: "Input",
        group: "Data Entry",
        description: "Single-line and multi-line text entry with sizes and validation status.",
        content: () => <InputPage />,
      },
      {
        key: "radio",
        title: "Radio",
        group: "Data Entry",
        description: "Choose a single option from a mutually exclusive group.",
        content: () => <RadioPage />,
      },
      {
        key: "select",
        title: "Select",
        group: "Data Entry",
        description: "Pick one option from an anchored dropdown list.",
        content: () => <SelectPage />,
      },
      {
        key: "switch",
        title: "Switch",
        group: "Data Entry",
        description: "Toggle a setting between on and off states.",
        content: () => <SwitchPage />,
      },
    ],
  },
  {
    label: "Data Display",
    pages: [
      {
        key: "card",
        title: "Card",
        group: "Data Display",
        description: "Group related content and actions in a bordered container.",
        content: () => <CardPage />,
      },
      {
        key: "statistic",
        title: "Statistic",
        group: "Data Display",
        description: "Display a prominent numeric value with a title, prefix, and suffix.",
        content: () => <StatisticPage />,
      },
      {
        key: "tag",
        title: "Tag",
        group: "Data Display",
        description: "Label categories or attributes, with closable and colored variants.",
        content: () => <TagPage />,
      },
    ],
  },
  {
    label: "Feedback",
    pages: [
      {
        key: "alert",
        title: "Alert",
        group: "Feedback",
        description: "Highlight informational, success, warning, or error messages.",
        content: () => <AlertPage />,
      },
      {
        key: "progress",
        title: "Progress",
        group: "Feedback",
        description: "Show completion progress with normal, success, and exception states.",
        content: () => <ProgressPage />,
      },
    ],
  },
];

const allPages = pageGroups.flatMap((group) => group.pages);

export function findPage(key: string): Page {
  return allPages.find((page) => page.key === key) ?? allPages[0];
}
