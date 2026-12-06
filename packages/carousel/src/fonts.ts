// The slides use Geist only, the font of the site's hero and body. Geist is
// built into takumi, so there is no font file to load and nothing is read
// from disk or the network. To add a font later, put it in FONTS as
// { name, data } and name it in FONT_FAMILY.

export const FONT_FAMILY = "Geist";

export const FONTS: { data: Buffer; name: string }[] = [];
