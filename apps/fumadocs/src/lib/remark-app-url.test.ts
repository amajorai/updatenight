import { describe, expect, test } from "bun:test";
import { remarkAppUrl, rewriteAppUrl } from "./remark-app-url";
import { defaultAppUrl } from "./shared";

const NEW = "https://updatenight.com";

describe("remarkAppUrl", () => {
  test("leaves the pages alone while the address is the default", () => {
    expect(
      rewriteAppUrl(`${defaultAppUrl}/device`, defaultAppUrl, defaultAppUrl),
    ).toBe(`${defaultAppUrl}/device`);
  });

  test("rewrites links, prose, code and JSX attributes to the set address", () => {
    const tree = {
      children: [
        {
          url: `${defaultAppUrl}/device`,
          children: [{ value: "app.updatenight.com/device" }],
        },
        { value: `Visit: ${defaultAppUrl}/device?user_code=ABCD-1234` },
        { value: '"verification_uri": "https://app.updatenight.com/device"' },
        { attributes: [{ value: `${defaultAppUrl}/advertise` }, { value: 3 }] },
        { value: "https://api.updatenight.com/api/auth" },
      ],
    };
    remarkAppUrl({ to: NEW })(tree);
    expect(tree).toEqual({
      children: [
        {
          url: `${NEW}/device`,
          children: [{ value: "updatenight.com/device" }],
        },
        { value: `Visit: ${NEW}/device?user_code=ABCD-1234` },
        { value: `"verification_uri": "${NEW}/device"` },
        { attributes: [{ value: `${NEW}/advertise` }, { value: 3 }] },
        { value: "https://api.updatenight.com/api/auth" },
      ],
    });
  });
});
