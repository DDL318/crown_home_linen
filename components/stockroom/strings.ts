// Words on the store keeper's screens. Owner screens are English only.
const keys = [
  "send", "recv", "store", "shorts", "arrive", "whichT", "tap", "chosen", "next", "back", "home", "check", "yes", "saved", "print",
  "tailor", "date", "by", "bales", "pieces", "pairs", "whichJ", "sent", "got", "pending", "goodH", "badH", "out", "size",
  "count", "nums", "sign", "shortB", "whichB", "miss", "video", "sup", "mark", "reported", "noshort", "shortC", "none",
  "shipment", "from", "to", "perBale", "tooMany", "number", "fill", "needVideo", "baleExists", "baleOut", "failed", "empty", "record",
  "supplier", "arrived", "upload", "addLine", "design", "noLines", "notWord", "docSays", "missingNums", "dupNums", "codeUsed", "total", "writeCode", "remove",
] as const;

export type Key = (typeof keys)[number];
export type Lang = "en" | "ta" | "si";

const words: Record<Lang, string[]> = {
  en: [
    "SEND TO TAILOR", "RECEIVE FROM TAILOR", "IN STORE", "SHORT BALES", "NEW BALES ARRIVED", "Which tailor?", "Click the bales that are going", "bales chosen", "NEXT", "BACK", "HOME", "Check. Is this correct?", "YES, SAVE", "Saved", "PRINT",
    "Tailor", "Date", "Entered by", "Bales", "pieces", "pairs", "Which job?", "Sent", "Already received", "Still with tailor", "Stitched pieces", "Damaged, cannot use", "Sign out", "Size",
    "Count", "Bale numbers", "Tailor signature", "SHORT FROM SUPPLIER", "Which bale is short?", "How many pieces are missing?", "Video received", "Report to supplier", "Mark as sent to supplier", "Sent to supplier", "No short bales.", "Short from supplier", "Nothing here.",
    "Shipment code", "From bale", "To bale", "Pairs in each bale (towels: pieces)", "That is more than there is. Count again.", "Type a number first.", "Fill in every box.", "Tick that the video was received.", "Those bale numbers are already in this shipment.", "That bale has already gone out.", "Not saved. Check the internet and try again.", "No bales in the store.", "What happened",
    "Supplier", "Date it arrived", "Upload the packing list (Word file)", "Add a line", "Design", "No bale lines found in this file. Type them with Add a line.", "Cannot read this file. Choose a Word (.docx) file, or type the lines.", "The document says", "Bale numbers missing from the list", "These bale numbers are listed twice", "This code is already used. Type a new one.", "Total", "Write this on every bale", "Remove",
  ],
  ta: [
    "தையலுக்கு அனுப்பு", "தையலில் இருந்து பெறு", "கடையில் உள்ளவை", "குறைவான பேல்கள்", "புதிய பேல்கள் வந்தன", "எந்த தையல்காரர்?", "அனுப்பும் பேல்களை அழுத்தவும்", "பேல்கள் தெரிவு", "அடுத்து", "பின்", "முகப்பு", "சரிபார்க்கவும். சரியா?", "ஆம், சேமி", "சேமிக்கப்பட்டது", "அச்சிடு",
    "தையல்காரர்", "திகதி", "பதிவு செய்தவர்", "பேல்கள்", "துண்டுகள்", "ஜோடிகள்", "எந்த வேலை?", "அனுப்பியது", "ஏற்கனவே வந்தது", "தையல்காரரிடம் உள்ளது", "தைத்த துண்டுகள்", "பழுது, பயன்படாது", "வெளியேறு", "அளவு",
    "எண்ணிக்கை", "பேல் எண்கள்", "தையல்காரர் கையொப்பம்", "சப்ளையரிடமிருந்து குறைவு", "எந்த பேலில் குறைவு?", "எத்தனை துண்டுகள் குறைவு?", "வீடியோ கிடைத்தது", "சப்ளையருக்கு அறிவிக்க", "சப்ளையருக்கு அனுப்பியதாக குறி", "சப்ளையருக்கு அனுப்பப்பட்டது", "குறைவான பேல்கள் இல்லை.", "சப்ளையர் குறைவு", "எதுவும் இல்லை.",
    "சரக்கு குறியீடு", "முதல் பேல் எண்", "கடைசி பேல் எண்", "ஒரு பேலில் உள்ள ஜோடிகள் (டவல்: துண்டுகள்)", "உள்ளதை விட அதிகம். மீண்டும் எண்ணவும்.", "முதலில் எண்ணைத் தட்டச்சு செய்யவும்.", "எல்லா கட்டங்களையும் நிரப்பவும்.", "வீடியோ கிடைத்ததை டிக் செய்யவும்.", "இந்த பேல் எண்கள் ஏற்கனவே உள்ளன.", "அந்த பேல் ஏற்கனவே அனுப்பப்பட்டது.", "சேமிக்கவில்லை. இணையத்தை சரிபார்த்து மீண்டும் முயற்சிக்கவும்.", "கடையில் பேல்கள் இல்லை.", "நடந்தவை",
    "சப்ளையர்", "வந்த திகதி", "பேக்கிங் பட்டியலை பதிவேற்றவும் (Word)", "வரி சேர்", "வடிவமைப்பு", "இந்த கோப்பில் பேல் வரிகள் இல்லை. வரி சேர் மூலம் தட்டச்சு செய்யவும்.", "இந்த கோப்பை படிக்க முடியவில்லை. Word (.docx) கோப்பை தெரிவு செய்யவும்.", "ஆவணத்தில் உள்ளது", "பட்டியலில் இல்லாத பேல் எண்கள்", "இரண்டு முறை உள்ள பேல் எண்கள்", "இந்த குறியீடு ஏற்கனவே உள்ளது. புதியதை தட்டச்சு செய்யவும்.", "மொத்தம்", "ஒவ்வொரு பேலிலும் இதை எழுதவும்", "நீக்கு",
  ],
  si: [
    "මැහුමට යවන්න", "මැහුමෙන් ලබාගන්න", "ගබඩාවේ ඇති දේ", "අඩු බේල්", "අලුත් බේල් ආවා", "කුමන මහන්නා?", "යවන බේල් ක්ලික් කරන්න", "බේල් තෝරා ඇත", "ඊළඟ", "ආපසු", "මුල් පිටුව", "පරීක්ෂා කරන්න. හරිද?", "ඔව්, සුරකින්න", "සුරැකිණි", "මුද්‍රණය",
    "මහන්නා", "දිනය", "ඇතුළත් කළේ", "බේල්", "කෑලි", "ජෝඩු", "කුමන වැඩය?", "යැවූ", "දැනටමත් ලැබුණු", "මහන්නා ළඟ ඇති", "මැසූ කෑලි", "හානියි, ගත නොහැක", "ඉවත් වන්න", "ප්‍රමාණය",
    "ගණන", "බේල් අංක", "මහන්නාගේ අත්සන", "සැපයුම්කරුගෙන් අඩුයි", "අඩු කුමන බේල් එකද?", "කෑලි කීයක් අඩුද?", "වීඩියෝව ලැබුණා", "සැපයුම්කරුට දැන්විය යුතු", "සැපයුම්කරුට යැවූ ලෙස සලකුණු කරන්න", "සැපයුම්කරුට යවා ඇත", "අඩු බේල් නැත.", "සැපයුම්කරුගේ අඩුව", "කිසිවක් නැත.",
    "තොග කේතය", "පළමු බේල් අංකය", "අවසාන බේල් අංකය", "එක් බේල් එකක ජෝඩු (තුවා: කෑලි)", "ඇති ප්‍රමාණයට වඩා වැඩියි. නැවත ගණන් කරන්න.", "පළමුව අංකයක් ටයිප් කරන්න.", "සියලු කොටු පුරවන්න.", "වීඩියෝව ලැබුණු බව සලකුණු කරන්න.", "මේ බේල් අංක දැනටමත් ඇත.", "ඒ බේල් එක දැනටමත් යවා ඇත.", "සුරැකුණේ නැත. අන්තර්ජාලය බලා නැවත උත්සාහ කරන්න.", "ගබඩාවේ බේල් නැත.", "සිදු වූ දේ",
    "සැපයුම්කරු", "ආ දිනය", "පැකිං ලැයිස්තුව උඩුගත කරන්න (Word)", "පේළියක් එක් කරන්න", "මෝස්තරය", "මේ ගොනුවේ බේල් පේළි නැත. පේළියක් එක් කර ටයිප් කරන්න.", "මේ ගොනුව කියවිය නොහැක. Word (.docx) ගොනුවක් තෝරන්න.", "ලේඛනයේ ඇත්තේ", "ලැයිස්තුවේ නැති බේල් අංක", "දෙවරක් ඇති බේල් අංක", "මේ කේතය දැනටමත් ඇත. අලුත් එකක් ටයිප් කරන්න.", "එකතුව", "සෑම බේල් එකකම මෙය ලියන්න", "ඉවත් කරන්න",
  ],
};

export function translate(lang: Lang, key: string) {
  const at = (keys as readonly string[]).indexOf(key);
  return words[lang][at] ?? words[lang][keys.indexOf("failed")];
}
