import { FilePlus2, Save } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  SegmentedControl,
  type SegmentedOption,
} from "@ui/SegmentedControl/SegmentedControl";
import type { SaveMode } from "../../lib/settings";

interface SaveModeToggleProps {
  value: SaveMode;
  onChange: (mode: SaveMode) => void;
  disabled?: boolean;
}

export function SaveModeToggle({
  value,
  onChange,
  disabled = false,
}: SaveModeToggleProps) {
  const { t } = useTranslation();

  const options: SegmentedOption<SaveMode>[] = [
    {
      value: "new_file",
      label: t("common.saveAsNewFile"),
      icon: <FilePlus2 size={14} />,
    },
    {
      value: "overwrite",
      label: t("common.overwriteOriginal"),
      icon: <Save size={14} />,
      tone: "warning",
    },
  ];

  return (
    <SegmentedControl
      options={options}
      value={value}
      onChange={onChange}
      ariaLabel={t("common.outputDestination")}
      disabled={disabled}
      accent="tool"
      surface="recessed"
    />
  );
}
