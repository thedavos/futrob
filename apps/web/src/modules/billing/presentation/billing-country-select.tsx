import { useMemo } from "react";
import { GlobeHemisphereWestIcon } from "@phosphor-icons/react";
import { Field, FieldLabel, SearchableSelect } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";

// ISO 3166-1 alpha-2. Intl also names regions that aren't countries (e.g. EU, ZZ).
// The payment status for the chosen country determines checkout availability.
const countries = `AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ
BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ
CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ
DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR
GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY
HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP
KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY
MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ
NA NC NE NF NG NI NL NO NP NR NU NZ OM
PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW
SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ
TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ
VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW`.split(/\s+/);

export function BillingCountrySelect({
  id,
  value,
  disabled,
  onChange,
}: {
  id: string;
  value: string;
  disabled: boolean;
  onChange: (country: string) => void;
}) {
  const { locale, t } = useI18n();
  const items = useMemo(() => {
    const names = new Intl.DisplayNames(locale, { type: "region" });
    const collator = new Intl.Collator(locale);
    return countries
      .map((code) => ({ value: code, label: names.of(code) ?? code }))
      .sort((a, b) => collator.compare(a.label, b.label));
  }, [locale]);

  return (
    <Field>
      <FieldLabel htmlFor={id}>{t("billing.pay.country")}</FieldLabel>
      <SearchableSelect
        id={id}
        items={items}
        icon={<GlobeHemisphereWestIcon size={18} aria-hidden />}
        value={value}
        disabled={disabled}
        onValueChange={onChange}
        searchLabel={t("billing.pay.searchCountry")}
        emptyLabel={t("billing.pay.noCountries")}
      />
    </Field>
  );
}
