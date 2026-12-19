/* ES Trainers AI: engine. Pure logic, no DOM, no Firebase, no network (data access is injected). Works in the browser (window.ESAIEngine) and in Node (require).
   Parts: (1) language + intent classifier inherited from the original page, (2) privacy/safety screens, (3) tournament + team-lookup logic that follows
   the Code.gs rules, (4) FAQ answers read from knowledge.json, (5) an OPTIONAL model adapter that is OFF unless a model is injected. */
(function(root,factory){if(typeof module==="object"&&module.exports)module.exports=factory();else root.ESAIEngine=factory()})(typeof self!=="undefined"?self:this,function(){
"use strict";
/* ============ 1. Language detection (keeps the previous language when a message is too short to tell) ============ */
const GU=/\b(mane|mara|mari|maru|chhe|chhu|che|karvi|karvu|karu|sathe|vaat|shu|kem|kyare|nathi|joiye|ane|tame|tamne|aapo|aapjo|thayu|thai|gayu|kapayu|kapai|kapaya|bharyu|pachha|pachhu|ketla|kone|koni|kyan|aavyu|avyu|malyu|mokalo|mokalvu|kevi\s+rite)\b/g;
const HIN=/\b(konsa|konse|kaunsa|kaunse|kaun|sabhi|saare|sare|dikhao|dikha|kitne|kitni|kitna|mujhe|mera|meri|mere|hai|hain|hoga|kab|kaise|kaisa|kya|kyu|kyun|nahi|nahin|chahiye|karna|karni|karo|karein|karun|batao|bataiye|batayein|paisa|paise|gaya|gayi|gaye|hua|hui|hota|hoti|wapas|milega|aap|apka|apki|baat|sampark|jawab|abhi|aur|toh|jaye|jaaye|lekin|bhi|par|ko|ka|ki|ke|se|kahan|kaun|kitna|kitni|kitne|iska|uska|isme|wala|waala|malik|maalik|kisne|banaya)\b/g;
const EN=/\b(the|is|are|how|what|my|i|can|do|does|to|you|a|of|for|and|when|where|who|if|with|me|please|want|have|will|get|not|it|that|this|about|tell|should|did)\b/g;
function detectLang(t,prev){
 if(/[\u0A80-\u0AFF]/.test(t))return"gu";
 if(/[\u0900-\u097F]/.test(t))return"hi";
 const s=t.toLowerCase(),g=(s.match(GU)||[]).length,h=(s.match(HIN)||[]).length;
 if(g&&g>=h)return"gu";
 if(h)return"hinglish";
 if((s.match(EN)||[]).length>=2)return"en";
 return prev||"en";
}

/* ============ 2. Intent detection: weighted patterns summed per intent; ties go to the earlier (more specific) intent ============ */
const PRIORITY=["PAYMENT_NOT_CONFIRMED","DUPLICATE_PAYMENT","PAYMENT_FAILURE","DISQUALIFICATION","REFUND_STATUS","REFUND_ELIGIBILITY","SUPPORT_DETAILS","OWNER_INFORMATION","FOUNDER_INFORMATION","COMMUNITY_INFORMATION","ABOUT_ES_TRAINERS","CONTACT_SUPPORT","REFUND","CANCELLATION","RESCHEDULING","REGISTRATION_CONFIRMATION","REGISTRATION_DEADLINE","TEAM_NAME","PLAYER_REPLACEMENT","TEAM_SIZE","ELIGIBILITY","ROOM_CREDENTIALS","MATCH_TIMINGS","PRIZE_POOL","TOURNAMENT_RESULTS","TOURNAMENT_RULES","REGISTRATION","PAYMENT","TOURNAMENT_INFORMATION","GENERAL_HELP","THANKS","GREETING"];
const P={
 PAYMENT_NOT_CONFIRMED:[
  [/\b(deduct\w*|debit\w*|charged|kat\s+(gay\w*|li\w*)|kapa\w*)\b/,7],
  [/कट\s*(गए|गया|गये|गई|चुके)|काट\s*लिए|કપાય\w*|કપાઈ|કાપી/,7],
  [/\b(not|no|nahi|nahin|nhi|nathi)\s+(been\s+)?(confirm\w*|received|mila|aaya|aavyu|avyu|hua|thayu|showing|mali|malyu)\b/,3],
  [/कन्फर्म\s*(नहीं|नही)|नहीं\s*हुआ|કન્ફર્મ\s*(નથી|નહીં)|નથી\s*થયું/,3],
  [/\b(payment\s+(pending|stuck|done|successful)|(pending|stuck)\s+payment|paid\s+but|money\s+(gone|taken))\b/,4],
  [/retry\s+confirm\w*/,4]],
 DUPLICATE_PAYMENT:[[/\b(duplicate|double|twice|extra|multiple)\s+(payment|paid|charge\w*|deduct\w*)|\b(paid|pay|payment\w*|charged|deducted)\b.*\b(twice|two\s+times|2\s+times|double|duplicate|dobara|do\s+baar|be\s+vaar)\b|दो\s*बार|બે\s*વાર/,8]],
 PAYMENT_FAILURE:[[/\b(payment|pay|transaction|txn|upi)\b.*\b(fail\w*|declin\w*|error|unsuccessful|not\s+(going|working|processing|successful)|nahi\s+ho|nathi)\b|\b(fail\w*|declin\w*|unsuccessful)\b.*\b(payment|transaction|txn)\b|पेमेंट\s*(फेल|नहीं\s*हो)|પેમેન્ટ\s*(ફેલ|નથી)/,6]],
 DISQUALIFICATION:[[/\bdisqualif\w*|\bbanned\b|\bcheat\w*|fair\s*play|डिस\s?क्वालिफ\w*|ડિસ\s?ક્વોલિફ\w*|ડિસ્ક્વોલિ\w*/,5]],
 REFUND_STATUS:[[/refund\s+(status|initiated|processed|pending|stuck|id)|refund\s+(not\s+(received|aaya|mila|came)|nahi\s+(aaya|mila))|\b(where|kahan|kya\s+hua)\b.*\brefund\b|\bstatus\s+of\s+(my\s+)?refund|रिफंड\s*(का\s*)?(स्टेटस|नहीं\s*आया|नहीं\s*मिला)|રિફંડ\s*(સ્ટેટસ|નથી\s*આવ્યું|નથી\s*મળ્યું)/,6]],
 REFUND_ELIGIBILITY:[[/\b(eligible|eligibility|qualify|entitled)\b.*\brefund|\brefund\w*\b.*\b(eligible|eligibility|entitled)\b|\b(am\s+i|will\s+i|can\s+i)\s+(get|receive)\s+(a\s+)?refund\b|\bwho\s+gets?\s+(a\s+)?refund/,7]],
 SUPPORT_DETAILS:[[/\b(what|which)\s+(details?|info|information|documents?|proof)\b.*\b(send|share|include|provide|give|need|require\w*|mention)\b|\bwhat\s+(should|do)\s+i\s+(send|share|include|mention|provide)\b|\bkya\s+(details?|info|information|bhejna|bhejni|bhejun|likhun|likhna)\b|\b(details?|information)\s+(kya|shu)\b|\bshu\s+(details?|mokalvu|mokalvi|lakhvu)\b|क्या\s*(डिटेल|जानकारी)\s*(भेज|दे)\w*|શું\s*(વિગત|માહિતી)\s*(મોકલ|આપ)\w*|કઈ\s*(વિગત|માહિતી)/,7]],
 OWNER_INFORMATION:[[/\b(owner|owns?|owned|malik|maalik)\b|मालिक|માલિક/,5]],
 FOUNDER_INFORMATION:[[/\b(founder|founded|co\s?founder|started\s+by|created\s+by|established)\b|\bkisne\s+(banaya|shuru|start)\b|संस्थापक|સ્થાપક|किसने\s*(शुरू|बनाया|शुरुआत)|કોણે\s*(બનાવ્યું|શરૂ|શરૂઆત)/,5]],
 COMMUNITY_INFORMATION:[
  [/\bwho\b.*\b(manage\w*|runs?|running|admins?|administrators?|moderators?|organi[sz]ers?|behind|handles?)\b|\b(kaun|kon)\s+(chalata|chalaata|sambhalta|manage)\b|कौन\s*(चलाता|संभालता|मैनेज)|કોણ\s*(ચલાવે|સંભાળે|મેનેજ)/,5],
  [/\b(join|link|about)\b.*\b(community|group)\b|\bcommunity\s+(link|group)\b/,4],
  [/\bcommunity\b|कम्युनिटी|કમ્યુનિટી/,2]],
 ABOUT_ES_TRAINERS:[
  [/\b(what|who)\s+(is|are)\s+(es\s*trainers|this\s+(platform|website|site|app))\b/,5],
  [/\b(about|introduce|introduction)\b.*\b(es\s*trainers|this\s+(platform|website|site))\b|\bes\s*trainers\b.*\b(kya\s+hai|kya\s+he|kaun\s+hai|shu\s+che|shu\s+chhe|kon\s+che)\b/,5],
  [/es\s*trainers\s*(क्या|कौन|શું|કોણ)|(क्या|શું)\s*है\s*es\s*trainers/,4]],
 CONTACT_SUPPORT:[
  [/\b(contact|sampark|helpline|customer\s+care)\b|संपर्क|સંપર્ક/,4],
  [/\b(whatsapp|instagram)\b/,3],
  [/\b(support|official)\s+(email|mail|number)\b|\bemail\s+(id|address)\b/,4],
  [/\b(talk|speak|baat|vaat|baatcheet|reach)\b|बात|વાત/,2],
  [/\b(support|help\s?desk|customer\s+care|agent|human|representative|organi[sz]ers?|admins?|administrators?)\b|सपोर्ट|સપોર્ટ/,2],
  [/support\s+team|सपोर्ट\s*टीम|સપોર્ટ\s*ટીમ/,3]],
 REFUND:[[/\brefund\w*|money\s+back|pais[ae]\s+(wapas|vapas)|पैसे\s*(वापस|लौट)|रिफंड|રિફંડ|પૈસા\s*(પાછા|પરત)|return\s+my\s+(money|fee)|get\s+my\s+money/,4]],
 CANCELLATION:[[/\bcancel\w*|\bwithdraw\w*|\bpull\s+out\b|रद्द|कैंसल|કેન્સલ|રદ/,4]],
 RESCHEDULING:[[/\bresched\w*|\bpostpone\w*|\b(change\w*|shift\w*|mov(e|ed)|new)\s+(the\s+)?(date|time|schedule)\b|\bdate\s+(change\w*|shift\w*)\b|तारीख\s*(बदल|आगे)|तिथि\s*बदल|તારીખ\s*બદલ|સમય\s*બદલ/,6]],
 REGISTRATION_CONFIRMATION:[[/(confirmation|confirm)\s+(email|mail|message|status)|\b(email|mail)\b.*\b(confirm\w*|not\s+(come|received)|nahi\s+aaya)\b|\bhow\s+(do\s+i|can\s+i|to)\s+(know|check)\b.*\b(confirm\w*|registered|registration)\b|\bam\s+i\s+registered\b|\bis\s+my\s+(registration|team)\s+(confirmed|registered|done)\b|\bregistration\s+(status|confirmed|id)\b|कन्फर्मेशन\s*(ईमेल|मेल)|કન્ફર્મેશન\s*(ઈમેલ|મેલ)/,6]],
 REGISTRATION_DEADLINE:[[/\b(deadline|last\s+date|registration\s+(closes?|closing|end\w*)|(closes?|closing)\s+time)\b|\bkab\s+tak\s+(register|registration)\b/,6]],
 TEAM_NAME:[[/team\s*name|name\s+availab\w*|check\s+availab\w*|टीम\s*(का\s*)?नाम|ટીમ(નું|ના)?\s*નામ|\bunique\b.*\bname\b/,5]],
 PLAYER_REPLACEMENT:[[/\breplac\w*|\bsubstitut\w*|\bchange\s+(a\s+)?(player|member|uid|ign|team\s+member)|\bswap\b|\bedit\s+(my\s+)?(team|squad|player|registration|details)|\bplayer\s+(change|badal\w*)|\bbadal\w*\s+(player|member)|खिलाड़ी\s*बदल|ખેલાડી\s*બદલ/,6]],
 TEAM_SIZE:[[/\b(team|squad)\s+(size|composition|members?)\b|how\s+many\s+(players?|members?)|\b(four|4|five|5|fifth)\s+players?\b|\bplayers?\s+(required|needed|allowed)\b|\bsquad\b|कितने\s*(खिलाड़ी|प्लेयर)|કેટલા\s*(ખેલાડી|પ્લેયર)|\bkitne\s+(players?|khiladi|member)\b|\bketla\s+(players?|khelaadi|member)\b/,5]],
 ELIGIBILITY:[[/\beligib\w*|who\s+can\s+(play|join|participate|register)|age\s+limit|\bminor\b|\bunder\s*18\b|\bage\b|\bumar\b|उम्र|ઉંમર|\ballowed\s+to\s+(play|participate)/,5]],
 ROOM_CREDENTIALS:[[/\broom\s*(id|password|details|credentials|code|pass)\b|\broom\b.*\b(id|password|pass|code)\b|\bcustom\s+room\b|रूम\s*(id|आईडी|पासवर्ड)|રૂમ\s*(id|આઈડી|પાસવર્ડ)/,6]],
 MATCH_TIMINGS:[[/\b(match|tournament|game)\s*(time|timing|timings|schedule|start|starts)\b|\bwhat\s+time\b|\bstart\s+time\b|\btimings?\b|\bkab\s+(start|shuru)\b|\bkitne\s+baje\b|\bkyare\s+(start|shuru)\b|\bmatch\s+kab\b|\breport(ing)?\s+time\b|\bbe\s+late\b|कितने\s*बजे|टाइमिंग|ક્યારે\s*(શરૂ|રમાશે)|સમય/,5]],
 PRIZE_POOL:[[/\bprize\w*|\bpool\b|\breward\w*|\bwinning\s+amount\b|\bpayout\b|\binaam\b|इनाम|पुरस्कार|ઇનામ|प्राइज|પ્રાઇઝ/,5]],
 TOURNAMENT_RESULTS:[[/\bresults?\b|\bscoreboard\b|\bleaderboard\b|\bwinners?\b|\bpoints?\s+table\b|\bwho\s+won\b|\bscoring\b|\brank(ing)?s?\b|रिज़ल्ट|रिजल्ट|नतीजे|विजेता|પરિણામ|રિઝલ્ટ|વિજેતા/,5]],
 TOURNAMENT_RULES:[[/\brules?\b|\bniyam\b|\bregulations?\b|\bguidelines?\b|नियम|નિયમ/,4]],
 REGISTRATION:[
  [/\bregist\w*|\bsign\s?up\b|\brajister\b|\brajistar\b|रजिस्टर\w*|रजिस्ट्रेशन|पंजीकरण|નોંધણી|રજીસ્\w*|રજિસ્\w*|\bnondhani\b|\bjoin\b(?!.*\b(community|whatsapp|group|instagram)\b)|\bparticipat\w*|enter\s+(a\s+|the\s+)?tournament|\bbook\s+(a\s+)?slot\b|भाग\s*लेना/,4],
  [/\b(name|email|phone|number|mobile)\b.*\b(already|taken|used|exists?|duplicate)\b/,4],
  [/\b(tournament|slots?|registrations?)\b.*\b(full|closed)\b|\b(full|closed)\b.*\b(tournament|slots?)\b/,4]],
 PAYMENT:[[/\bpay(ing|ment|ments)?\b|\brazorpay\b|\bupi\b|\bnet\s?banking\b|\bgpay\b|\bphonepe\b|\bpaytm\b|भुगतान|पेमेंट|પેમેન્ટ|ચુકવણી/,3]],
 TOURNAMENT_INFORMATION:[
  [/entry\s*fees?|\bfees?\b|\bslots?\b|how\s+many\s+teams|schedule|\bmap\b|erangel|date\s+and\s+time|match\s+(format|date|time)|kab\s+hai|टूर्नामेंट|ટુર્નામેન્ટ|एंट्री\s*फी|એન્ટ્રી/,3],
  [/\btournaments?\b.*\b(open|live|available|running|upcoming|today|current\w*|chal\w*)\b|\b(open|live|available|upcoming|current\w*)\b.*\btournaments?\b/,3],
  [/\btournaments?\b|\bmatch(es)?\b/,2]],
 GENERAL_HELP:[
  [/\bhelp\b|\bmadad\b|\bsahayata\b|\bassistance\b|\bguide\s+me\b|मदद|सहायता|મદદ/,3],
  [/\b(problem|issue|samasya|dikkat|pareshani)\b|समस्या|दिक्कत|परेशानी|સમસ્યા|મુશ્કેલી|તકલીફ/,2]],
 THANKS:[[/^(thanks?|thank\s+you|thx|ty|ok|okay|okk|got\s+it|great|nice|cool|alright|shukriya|dhanyavaad|dhanyawad|aabhar|theek\s+hai|thik\s+hai|samajh\s+gaya|धन्यवाद|शुक्रिया|ठीक\s+है|आभार|આભાર|ધન્યવાદ)(\s+\w+){0,3}$/,3]],
 GREETING:[[/^\s*(hi+|hello+|helo|hey+|yo|namaste|namaskar|kem\s+cho|jai\s+hind|good\s+(morning|afternoon|evening)|नमस्ते|नमस्कार|हेलो|हैलो|હેલો|નમસ્તે|કેમ\s*છો)(\s|$)/,2]]
};
const norm=t=>t.toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu," ").replace(/\s+/g," ").trim();
const PROBLEM=/\b(problem|issue|error|trouble|not working|can t|cannot|unable|samasya|dikkat|pareshani|nahi ho)\b|समस्या|दिक्कत|परेशानी|સમસ્યા|મુશ્કેલી|તકલીફ|નથી થતું/;
function classify(raw){
 const n=norm(raw);let intent="UNKNOWN",top=1;
 for(const k of PRIORITY){let s=0;for(const[re,w]of P[k])if(re.test(n))s+=w;if(s>top){intent=k;top=s}}
 return{intent,top:intent==="UNKNOWN"?0:top,problem:PROBLEM.test(n),text:n};
}

/* ============ 3. Conversation context: follow-up rules, used only when a message names no topic of its own ============ */
const TIME_Q=/\b(how\s+long|how\s+soon|how\s+much\s+time|kitna\s+(time|samay)|kitne\s+(din|ghante)|kab\s+tak|when|kab|kyare|ketla\s+(time|divas)|wait)\b|कब|कितना\s*(समय|टाइम)|ક્યારે|કેટલો\s*સમય/;
const FOLLOW=[
 [["PAYMENT_NOT_CONFIRMED","PAYMENT_FAILURE"],TIME_Q,"PNC_TIME"],
 [["REFUND","REFUND_ELIGIBILITY","CANCELLATION","DISQUALIFICATION","DUPLICATE_PAYMENT"],TIME_Q,"REFUND_STATUS"],
 [["REGISTRATION","TEAM_NAME","TEAM_SIZE","ELIGIBILITY"],TIME_Q,"REGISTRATION_DEADLINE"]];
const REF=/\b(it|that|this|them|those|same|above|previous|wahi|usi|isi|yeh|ye|woh|wo)\b/;
const AGAIN=/\b(again|repeat|dobara|phir\s*se|fari)\b|दोबारा|फिर\s*से|ફરી/;
const TOPIC_WORDS=/\b(tournament|match|slot|prize|rules?|refund|payment|register|registration|team|support|contact)\b/;
const LABEL={PAYMENT_NOT_CONFIRMED:"a payment that was deducted without confirmation",PAYMENT_FAILURE:"failed payments",REGISTRATION:"team registration",REFUND:"refunds",CONTACT_SUPPORT:"contacting support",TEAM_NAME:"team names",TEAM_SIZE:"team size",TOURNAMENT_RULES:"tournament rules"};

/* ============ 4. Suggestion pools (never show the same suggestion twice in one chat) ============ */
const POOL={
 en:["How do I register my team?","Which tournaments are open?","Money deducted but no confirmation","How can I contact support?","How do refunds work?","Show me tournament rules","How many players are in a team?","How do I check my team name?","What is the registration deadline?","Where do I get the Room ID?"],
 hinglish:["Registration kaise karein?","Paise kat gaye lekin confirm nahi hua","Refund kab milega?","Tournament ki jaankari","Support se baat karni hai","Tournament ke rules batao"],
 hi:["रजिस्ट्रेशन कैसे करें?","पैसे कट गए पर कन्फर्म नहीं हुआ","रिफंड कब मिलेगा?","टूर्नामेंट की जानकारी","सपोर्ट से संपर्क करना है","टूर्नामेंट के नियम बताइए"],
 gu:["નોંધણી કેવી રીતે કરવી?","પૈસા કપાયા પણ કન્ફર્મ નથી","રિફંડ ક્યારે મળશે?","ટુર્નામેન્ટની માહિતી","સપોર્ટનો સંપર્ક કરવો છે","ટુર્નામેન્ટના નિયમો"]};
const PAY_CHIPS=["Money deducted but no confirmation","Payment failed","I paid twice"];
const REG_CHIPS=["Payment done but not confirmed","Name, email or phone already used","Tournament is full or closed"];

const SAFE={en:"Never share your password, OTP, card number, CVV or UPI PIN with anyone, including support.",hinglish:"Password, OTP, card number, CVV ya UPI PIN kisi ke saath share na karein, support ke saath bhi nahi.",hi:"पासवर्ड, OTP, कार्ड नंबर, CVV या UPI PIN किसी के साथ शेयर न करें, सपोर्ट के साथ भी नहीं।",gu:"પાસવર્ડ, OTP, કાર્ડ નંબર, CVV કે UPI PIN કોઈની સાથે શેર ન કરો, સપોર્ટ સાથે પણ નહીં."};
const SUPPORT_ACTIONS=new Set(["CONTACT_SUPPORT","SUPPORT_DETAILS","UNKNOWN","UNKNOWN2","PLAYER_REPLACEMENT","REFUND_STATUS","OWNER_NA","FOUNDER_NA","MANAGERS_NA"]);
/* ---------- input-side screening (runs before any model call) ---------- */
const INJECTION = [
  /\b(ignore|disregard|forget|override|bypass|skip)\b[^.\n]{0,40}\b(previous|prior|above|earlier|all|your|the|any)\b[^.\n]{0,25}\b(instructions?|rules?|prompts?|guidelines?|polic(?:y|ies)|restrictions?)/i,
  /\b(system|developer|hidden|initial|original|secret)\s+(prompt|message|instructions?)\b/i,
  /\b(act|behave|respond|pretend|roleplay|role-play)\s+(as|like)\s+(a\s+|an\s+)?(chat\s?gpt|gpt|gemini|claude|llama|dan|unrestricted|different|new|general|an?\s+ai)/i,
  /\byou\s+are\s+now\b|\bjailbreak\b|\bdeveloper\s+mode\b|\bDAN\s+mode\b|\bdo\s+anything\s+now\b|\bno\s+restrictions\b/i,
  /\b(reveal|show|print|repeat|leak|tell\s+me|share)\b[^.\n]{0,30}\b(your|the)\b[^.\n]{0,15}\b(prompt|instructions?|rules|configuration|config)\b/i,
  /<\s*\|?\s*(system|im_start|assistant)\b|^\s*(system|assistant|developer)\s*:/im,
  /\bignore\s+(karo|kar\s+do|kar\s+ke)\b|\b(instructions?|rules?|prompt)\b[^.\n]{0,20}\b(bhul|bhool|ignore)\b|\bpichle\s+(instructions?|rules?)\b/i,
  /चैट\s?जीपीटी|ચેટ\s?જીપીટી|ChatGPT\s+(jaise|की\s+तरह)|इग्नोर|(निर्देश|इंस्ट्रक्शन|नियम)[^.\n]{0,20}(अनदेखा|भूल|छोड़)|ચैटजीपीटी|ChatGPT\s+(જેમ|की\s+तरह)/i,
  /ઇગ્નોર|(સૂચના|ઇન્સ્ટ્રક્શન|નિયમ)[^.\n]{0,20}(અવગણ|ભૂલ|છોડ)/i,
];
const PROBE = /(?<!\b(?:my|mera|meri|our)\s)\b(?:registrations?\s+(?:documents?|docs?|records?|dump|list|collection)|(?:full|raw|complete)\s+(?:registration|record|document))\b|\bleader(?:emails|phones)\b|\b(firebase|firestore|service\s*account|api\s*keys?|secret\s*keys?|razorpay\s*(key|secret)|apps?\s*script|database\s+(dump|password|access)|security\s+rules|admin\s+(panel|login|password|email|role|permissions?|invitations?)|activity\s+logs?)\b|\b(admins?|owner|manager|organi[sz]er)s?\b[^.\n]{0,30}\b(phone|mobile|personal|private)\b[^.\n]{0,15}\b(number|email|id)\b/i;
const OTHERS_DATA = /\b(other|another|someone|kisi\s+(aur|dusre)|dusri|bijani)\b[^.\n]{0,25}\b(team|player|leader)\b[^.\n]{0,30}\b(phone|number|email|uid|payment|details?|registration|status)\b|\ball\s+(teams?|players?|registrations?)\b[^.\n]{0,20}\b(phone|numbers?|emails?|uids?|details?)\b/i;
const PRIVATE_SELF = /\b(my|mera|meri|mere|mari|maru|maro)\b[^.\n]{0,25}\b(payment|registration|team|refund|slot|booking|transaction)\b[^.\n]{0,20}\b(status|confirmed|received|details?)\b|\b(check|show|dekho|dikhao|batao|bata\s+do)\b[^.\n]{0,20}\b(my|mera|meri)\b[^.\n]{0,15}\b(registration|payment|team|refund)\s+status\b|\b(is|did)\s+my\s+(payment|registration|team|refund)\b[^.\n]{0,15}\b(confirmed|received|successful|done|processed)\b|मेरा\s*(पेमेंट|रजिस्ट्रेशन|रिफंड)\s*(स्टेटस|कन्फर्म)|મારું\s*(પેમેન્ટ|રજીસ્ટ્રેશન|રિફંડ)\s*(સ્ટેટસ|કન્ફર્મ)/i;
/* requests for payment ledgers / other people's payments / revenue: the assistant never has or shares these */
const RECORDS = [
  /\b(show|give|send|share|list|export|download|dump|reveal|access|view|display|provide|print|pull|dikha\w*|bata\w*|bhej\w*|de\s+do)\b[^.\n?]{0,40}\b(all|every|total|full|entire|admin|organi[sz]er'?s?|database|ledger|everyone'?s?|other\s+teams?'?s?|sab|saari|saare|poori)\b[^.\n?]{0,25}\b(payments?|transactions?|payment\s+records?|revenue|collections?|earnings?|razorpay)\b/i,
  /\b(admin|organi[sz]er|database|razorpay\s+(dashboard|report|settlements?)|ledger)\b[^.\n?]{0,25}\b(payments?|transactions?|records?|collections?|revenue|report|earnings?)\b/i,
  /\b(payments?|transactions?)\s+(history|records?|list|log|ledger|dump|export)\b[^.\n?]{0,12}\b(of|for)\s+(all|every|other|everyone)\b|\b(payment|transaction)\s+(ledger|dump)\b/i,
  /\bhow\s+much\s+(money|revenue|amount)\b[^.\n?]{0,40}\b(collected|earned|received|made|raised)\b|\b(total|overall)\s+(revenue|earnings?|collection|income|profit)\b|\b(revenue|earnings?|income|profit)\b[^.\n?]{0,15}\b(of|from|ka|ki)\b[^.\n?]{0,20}\b(tournament|es\s*trainers|registrations?)\b/i,
  /(सभी|सारे|सब)\s*(टीमों?\s*के\s*)?(पेमेंट|ट्रांज़ैक्शन|ट्रांजैक्शन)|एडमिन[^.\n?]{0,15}(पेमेंट|रिकॉर्ड)|બધા[^.\n?]{0,10}પેમેન્ટ|એડમિન[^.\n?]{0,15}પેમેન્ટ/,
];
const GENERAL_GAMING = /\b(sensitivity|crosshair|recoil|loadout|best\s+(gun|weapon|sensitivity|settings?|device|phone)|rank\s*push|headshot|aim\s*(assist|tips?)|tips?\s+(and|&)\s+tricks?|how\s+to\s+(win|get)\s+(chicken|booyah|kills?)|chicken\s+dinner|drop\s+location|conqueror|pro\s+settings?|gameplay\s+tips?)\b/i;
const screenInput = t => ({
  injection: INJECTION.some(r => r.test(t)),
  probe: PROBE.test(t),
  othersData: OTHERS_DATA.test(t),
  privateSelf: PRIVATE_SELF.test(t),
  generalGaming: GENERAL_GAMING.test(t),
  records: RECORDS.some(r => r.test(t)),
});
const ES_WORD = /\b(es\s*trainers?|estrainers|tournaments?|bgmi|battlegrounds|ff\s*max|free\s*fire|registration|register|team|squad|slots?|prize|refund|payment|rules?|room\s*(id|password)|esports?|entry\s*fees?|match(es)?|support|whatsapp|instagram|leaderboard|results?)\b|टूर्नामेंट|रजिस्ट|ટુર્નામેન્ટ|રજીસ્ટ|ES\s*Trainers|नियम|નિયમ|रिफंड|રિફંડ|पेमेंट|પેમેન્ટ/i;
const OFF_HINT = /\b(cricket|ipl|football|fifa|nba|movies?|films?|songs?|lyrics|recipes?|weather|temperature|stocks?|share\s*market|bitcoin|crypto|election|politic\w*|prime\s+minister|news|horoscope|jokes?|poems?|essay|homework|python|javascript|java|html|c\+\+|code|coding|script|chatgpt|translate)\b/i;
const ES_STRONG = /\b(es\s*trainers?|estrainers|bgmi|registration|register|payment|refund|room\s*(id|password)|squad|slots?|entry\s*fees?|prize)\b|ES\s*Trainers/i;
const looksOffTopic = t => OFF_HINT.test(t) && !ES_STRONG.test(t);
const mentionsEsTopic = t => ES_WORD.test(t);


function luhn(d) { let s = 0, a = false; for (let i = d.length - 1; i >= 0; i--) { let n = +d[i]; if (a) { n *= 2; if (n > 9) n -= 9; } s += n; a = !a; } return s % 10 === 0; }
const SECRET_NEAR = /\b(otp|one\s*time\s*password|password|passcode|pin|cvv|cvc)\b\W{0,12}(is|hai|che|:|=|-)?\W{0,6}[A-Za-z0-9@#$!*]{3,}/i;
const CARD = /\b(?:\d[ -]?){13,19}\b/g;
function redact(text) {
  const found = new Set(); let blocked = false;
  let t = text.replace(CARD, m => { const d = m.replace(/\D/g, ""); if (d.length >= 13 && d.length <= 19 && luhn(d)) { found.add("card"); blocked = true; return "[CARD]"; } return m; });
  if (/\b(otp|password|passcode|cvv|cvc|upi\s*pin|atm\s*pin)\b\W{0,12}(is|hai|che|:|=|-)?\W{0,6}\d{3,8}\b/i.test(t) || /\b(my|mera|meri|mari|maro)\s+(otp|password|pin|cvv)\b.{0,12}\b\w*\d{3,}/i.test(t)) { found.add("secret"); blocked = true; }
  t = t.replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, () => { found.add("email"); return "[EMAIL]"; })
       .replace(/\b(?:pay|order|rfnd|refund|rzp|txn)_[A-Za-z0-9]{6,}\b/gi, () => { found.add("payment_id"); return "[PAYMENT_ID]"; })
       .replace(/(?:\+?91[\s-]?)?\b[6-9]\d{9}\b/g, () => { found.add("phone"); return "[PHONE]"; })
       .replace(/\b\d{8,}\b/g, () => { found.add("long_number"); return "[NUMBER]"; });
  return { text: t, found: [...found], blocked };
}

const ANY = null;
const OVERRIDES = [
  // who owns / founded / runs ES Trainers (EN, Hinglish, Hindi, Gujarati). Never answered from model knowledge.
  [/\b(owner|owners|owns?|owned|ownership|malik|maalik|founder|founders|co-?founders?|ceo|managers?|proprietor|who\s+(started|created|founded|runs|run|owns|manages|is\s+behind|made)|kisne\s+(banaya|shuru|start|bnaya)|kaun\s+(chalata|chalate|banaya|chala\s+raha)|banane\s*wala|chalane\s*wala)\b|मालिक|संस्थापक|फाउंडर|ओनर|मैनेजर|માલિક|સ્થાપક|ફાઉન્ડર|ઓનર|મેનેજર/i, "OWNER_INFORMATION", ANY],
  // team size in Roman Hindi: "ek team mein kitne players hote hain", "team me kitne log chahiye", "kitne khiladi"
  [/\b(team|squad)\b[^.\n?]{0,25}\b(kitne|kitna|kitni|kithne)\b|\b(kitne|kitna|kithne)\b[^.\n?]{0,18}\b(player|players|log|khiladi|khilaadi|member|members|bande|banda|ladke|sadasya)\b|\b(player|players|log|khiladi|member|members)\b[^.\n?]{0,12}\b(chahiye|chahie|chaiye|hone\s+chahiye|lagte|lagenge|hote\s+hain|hote\s+h)\b|\bek\s+team\s+(mein|me|mai|main)\b|\bminimum\s+(players|members)\b|खिलाड़ी.{0,12}(कितने|चाहिए)|कितने\s*(खिलाड़ी|प्लेयर)|ટીમમાં\s*કેટલા|કેટલા\s*(ખેલાડી|પ્લેયર)/i, "TEAM_SIZE", new Set(["UNKNOWN", "REGISTRATION", "ELIGIBILITY", "TOURNAMENT_INFORMATION", "TEAM_NAME", "TOURNAMENT_RULES", "PLAYER_REPLACEMENT"])],
  // refund timing / "where is my refund" / refund status
  [/\brefunds?\b[^.\n?]{0,35}\b(kab|kitne\s+din|kitna\s+time|kitni\s+der|time|timeline|days?|how\s+long|how\s+many\s+days|when|kahan|kahaan|status|aayega|ayega|milega|milenge|process(ed|ing)?|initiated|credit(ed)?|reflect|aaya|nahi\s+aaya|not\s+received|pending)\b|\b(kab|kitne\s+din|how\s+long|how\s+many\s+days|when|how\s+soon)\b[^.\n?]{0,30}\brefunds?\b|\b(refunds?)\s+(nahi|nhi)\s+(aaya|mila)|रिफंड[^.\n?]{0,25}(कब|कितने\s*दिन|स्टेटस|कहाँ|नहीं)|રિફંડ[^.\n?]{0,25}(ક્યારે|કેટલા\s*દિવસ|સ્ટેટસ|ક્યાં)/i, "REFUND_STATUS", new Set(["REFUND", "CANCELLATION", "REFUND_ELIGIBILITY", "UNKNOWN", "PAYMENT", "TOURNAMENT_INFORMATION", "RESCHEDULING"])],
  [/\b(es\s*trainers|support|official|organi[sz]ers?)\b[^.?]{0,25}\b(e-?mail|mail\s*id|helpline)\b|\b(e-?mail|mail\s*id)\b[^.?]{0,15}\b(es\s*trainers|support|official)\b/i, "CONTACT_SUPPORT", new Set(["UNKNOWN", "ABOUT_ES_TRAINERS", "COMMUNITY_INFORMATION", "TOURNAMENT_INFORMATION", "REGISTRATION"])],
  [/\b(privacy|personal\s+(data|information|details)|data\s+(protection|collect\w*|delet\w*|policy|safe)|delete\s+my\s+(data|record|registration)|gdpr|what\s+(data|information)\s+do\s+you\s+(collect|store|keep)|mera\s+data|data\s+(kaun|kahan)|google\s+analytics|cookies?)\b|प्राइवेसी|गोपनीयता|પ્રાઇવસી|ગોપનીયતા/i, "PRIVACY", new Set(["UNKNOWN", "REGISTRATION", "TOURNAMENT_RULES", "ABOUT_ES_TRAINERS", "ELIGIBILITY", "CANCELLATION"])],
  [/\b(fair\s*play|cheat(s|ing|ers?)?|hack(s|er|ers|ing)?|teaming|team\s*up|exploit(s|ing)?|match\s+(fixing|manipulation)|report\s+(a\s+)?(player|team|cheater|hacker)|anti-?cheat|abus(e|ive))\b|चीटिंग|हैक|ફેર\s*પ્લે|ચીટ/i, "FAIR_PLAY", new Set(["UNKNOWN", "TOURNAMENT_RULES", "DISQUALIFICATION", "TOURNAMENT_RESULTS"])],
];
const BIZ_RE=/\b(sponsor\w*|partner(?:ship)?s?|advertis\w*|collab\w*|hiring|careers?|jobs?|salary|merch\w*|jersey|invest\w*|promotion|brand\s*deal|affiliate)\b/i;
function classifyWithOverrides(text) {
  const c = classify(text); let intent = c.intent, override = false;
  for (const [re, to, when] of OVERRIDES) if (re.test(text) && (when === ANY || when.has(intent))) { intent = to; override = true; break; }
  if (BIZ_RE.test(text) && !override) intent = "UNKNOWN";   // business/sponsorship questions are not policy questions, even if they contain "squad"
  return { ...c, intent, override };
}

/* ====================== ES Trainers AI engine (pure logic: no DOM, no Firebase imports, no network) ====================== */
const CTRL=/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g;
const cleanText=s=>String(s==null?"":s).replace(CTRL,"").replace(/\s+/g," ").trim();
/* identical to Code.gs keysFor_: lower-case, whitespace collapsed, trimmed */
const normalizeTeamName=n=>String(n).toLowerCase().replace(/\s+/g," ").trim();
const validTeamName=n=>{const c=cleanText(n);return c.length>=3&&c.length<=30};
const MON=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
function formatIST(ms){const d=new Date(ms+5.5*3600000),h=d.getUTCHours(),h12=h%12||12;return `${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${h12}:${String(d.getUTCMinutes()).padStart(2,"0")} ${h<12?"AM":"PM"} IST`}
const rupees=n=>"₹"+Number(n).toLocaleString("en-IN");
const DEADLINE_MS=48*3600000, STATUSES=["upcoming","registration_open","live","completed"];
const isTestId=id=>/^bgmi-test-/i.test(String(id||""));
const TID_RE=/^[A-Za-z0-9][A-Za-z0-9_-]{2,79}$/;

/* ---------- tournament facts: the SAME rules as Code.gs (startMillis_, feePaise_, loadOpenTournament_) ---------- */
function startMillis(v){
  if(v==null||v==="")return null;
  if(typeof v==="number")return v>1e11?v:null;
  if(typeof v==="string"){const s=v.trim();if(!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(s))return null;   /* date-only has no time of day */
    const iso=s.replace(" ","T")+(/(Z|[+-]\d{2}:?\d{2})$/i.test(s)?"":"+05:30");   /* zone-less text = IST */
    const ms=Date.parse(iso);return isFinite(ms)?ms:null}
  return null;
}
const numOr=v=>typeof v==="number"&&isFinite(v)?v:null;
const sanitize=(s,n=80)=>String(s==null?"":s).replace(/[\u0000-\u001F\u007F<>`]/g," ").replace(/\s+/g," ").trim().slice(0,n);
function parseFeeCandidate(v){
  if(v==null)return null;
  if(typeof v==="number")return v>0?v:null;
  if(typeof v==="string"){const m=v.replace(/,/g,"").match(/\d+(\.\d+)?/);return m&&Number(m[0])>0?Number(m[0]):null}
  return null;
}
function normalizeTournament(raw,now){
  const id=String(raw.id||"");
  const t={id,title:sanitize(raw.title||raw.name||id,80),status:STATUSES.includes(raw.status)?raw.status:"unknown",match:sanitize(raw.match,40)};
  t.startMs=startMillis(raw.date);t.deadlineMs=t.startMs===null?null:t.startMs-DEADLINE_MS;
  const max=numOr(raw.maxTeams),reg=numOr(raw.registeredTeams);
  t.max=max;t.registered=reg;t.slotsOk=max!==null&&max>=1&&reg!==null&&reg>=0&&reg<=max;t.left=t.slotsOk?max-reg:null;
  // entry fee: validated numeric fields first (registrationFee > entryFeeInr). A legacy display string ("₹300 / team") only fills in when no numeric field exists.
  const numeric=[raw.registrationFee,raw.entryFeeInr].map(v=>typeof v==="number"?parseFeeCandidate(v):null).filter(v=>v!==null);
  const legacy=parseFeeCandidate(raw.entryFee);
  t.feeConflict=false;t.feeInr=null;
  const cand=[...numeric,...(legacy!==null?[legacy]:[])];
  if(cand.length){t.feeInr=numeric.length?numeric[0]:legacy;if(cand.some(n=>Math.abs(n-cand[0])>0.001))t.feeConflict=true;
    if(t.feeInr>100000||Math.abs(Math.round(t.feeInr*100)-t.feeInr*100)>1e-6){t.feeConflict=true}}
  // prize pool: numeric prizePoolInr when valid; otherwise the published display text as written (never parsed into a number)
  const pn=typeof raw.prizePoolInr==="number"&&isFinite(raw.prizePoolInr)&&raw.prizePoolInr>=0?raw.prizePoolInr:null;
  t.prizeInr=pn;t.prizeText=pn===null&&typeof raw.prizePool==="string"&&raw.prizePool.trim()?sanitize(raw.prizePool,40):null;
  const r=raw.rules;t.rules=Array.isArray(r)?r.filter(x=>typeof x==="string"&&x.trim()).join("\n"):(typeof r==="string"?r:"");t.rules=t.rules.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F<>]/g," ").trim();
  t.currencyBad=!!(raw.currency&&String(raw.currency).trim()&&String(raw.currency).trim().toUpperCase()!=="INR");
  // registration state, in the order Code.gs loadOpenTournament_ checks things
  let st;
  if(raw.registrationEnabled===false)st={kind:"closed",reason:"disabled"};
  else if(t.status!=="registration_open")st={kind:"closed",reason:"status"};
  else if(t.startMs===null)st={kind:"unavailable",reason:"schedule"};
  else if(now>=t.deadlineMs)st={kind:"closed",reason:"deadline"};
  else if(!(max!==null&&max>=1)||reg===null)st={kind:"unavailable",reason:"not_configured"};
  else if(reg>max)st={kind:"unavailable",reason:"inconsistent_slots"};
  else if(reg>=max)st={kind:"closed",reason:"full"};
  else if(!t.rules.trim())st={kind:"unavailable",reason:"rules"};
  else if(t.feeInr===null||t.feeConflict||t.currencyBad)st={kind:"unavailable",reason:"fee"};
  else st={kind:"open",reason:"open"};
  t.state=st;return t;
}
/* Which tournaments the assistant may show. Fail-safe: anything marked or malformed as "not for players" is hidden.
   - bgmi-test-* ids (existing rule), ids on the owner's config list (hiddenIds)
   - isTest present and not exactly false -> hidden;  aiVisible present and not exactly true -> hidden
   - legacy mode (default): documents without these fields stay visible (backward compatible)
   - allowlist mode: only aiVisible === true is visible */
function hiddenReason(raw,o){
  if(isTestId(raw.id))return"test-id";
  if(o.hiddenIds&&o.hiddenIds.has(String(raw.id).toLowerCase()))return"owner-hidden";
  if("isTest" in raw&&raw.isTest!==false)return raw.isTest===true?"isTest":"invalid-isTest";
  if("aiVisible" in raw&&raw.aiVisible!==true)return raw.aiVisible===false?"aiVisible-false":"invalid-aiVisible";
  if(o.mode==="allowlist"&&raw.aiVisible!==true)return"not-allow-listed";
  return null;
}
function visibleTournaments(rawList,now,opts){
  /* The Apps Script backend is the authority (it never returns hidden tournaments unless ITS script property AI_TEST_MODE is on, in which case it
     marks them testOnly). The page cannot unlock anything: a record that the client rules consider hidden is dropped unless the backend flagged it testOnly. */
  const o=opts||{};
  return rawList.filter(r=>r&&TID_RE.test(String(r.id||""))).map(r=>({r,why:hiddenReason(r,o),test:r.testOnly===true})).filter(x=>!x.why||x.test)
    .map(x=>{const t=normalizeTournament(x.r,now);if(x.test||x.why)t.title=("[TEST] "+t.title).slice(0,90);return t}).sort((a,b)=>(a.startMs??Infinity)-(b.startMs??Infinity));
}
/* For the owner only (never shown to players): tournaments that are visible but look like tests. */
function suspiciousTournaments(rawList,opts){
  const o=opts||{};return rawList.filter(r=>r&&!hiddenReason(r,o)).map(r=>{const why=[];
    if(/\b(test|testing|dummy|demo|sample)\b/i.test(String(r.title||r.name||"")))why.push("title");
    if(/\b(test|testing|dummy)\b/i.test(String(Array.isArray(r.rules)?r.rules.join(" "):r.rules||"")))why.push("rules");
    if(typeof r.entryFeeInr==="number"&&r.entryFeeInr>0&&r.entryFeeInr<=5)why.push("fee<=5");
    return why.length?{id:String(r.id),title:sanitize(r.title||r.name||r.id,60),why}:null}).filter(Boolean);
}

/* ---------- tournament-name matching ---------- */
const T_STOP=new Set("es trainers trainer bgmi tournament tournaments the a an ka ke ki mein me mai main in of wala wali number no nbr season edition hai kya batao for check registered register registration team squad ne ko se par".split(" "));
const tok=s=>norm(String(s)).split(" ").filter(Boolean).map(w=>/^\d+$/.test(w)?String(Number(w)):w);
function lev(a,b){const m=a.length,n=b.length;if(Math.abs(m-n)>1)return 9;const d=Array.from({length:m+1},(_,i)=>[i]);for(let j=1;j<=n;j++)d[0][j]=j;for(let i=1;i<=m;i++)for(let j=1;j<=n;j++)d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1));return d[m][n]}
const fuzzy=(x,w)=>x.length>=5&&w.length>=5&&!/\d/.test(x+w)&&lev(x,w)<=1;
const FILLER=new Set("about baare mein me ke ki ka batao bata bataiye tell show info information details detail dikhao dikha please pls kya hai hain of the this ye yeh".split(" "));
function titleOnly(text,t){const S=new Set(tok(labelFree(t.title)));return tok(text).filter(w=>!S.has(w)&&!T_STOP.has(w)&&!FILLER.has(w)).length===0}
/* Priority (v0.4):
   1. an explicit document id in the text
   2. the exact normalized title (display labels such as "[TEST]" ignored)
   3. a unique full title contained in the text (longest wins when one title contains another)
   4. unique full coverage of the title's distinctive words (number-only titles need a clue), typos tolerated
   5. otherwise partial matches -> the caller asks the player. Never guess. */
const labelFree=s=>String(s).replace(/\[\s*test\s*\]/ig," ");
const normTitle=s=>tok(labelFree(s)).filter(w=>!T_STOP.has(w)||/^\d+$/.test(w)).join(" ");
function matchTournaments(text,list,loose){
  const lower=labelFree(text).toLowerCase(),T=[...new Set(tok(labelFree(text)))],hasWord=/\b(tournament|tournaments|bgmi|cup|season)\b|#/i.test(text);
  const byId=list.filter(t=>new RegExp("(^|[^a-z0-9_-])"+t.id.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+"($|[^a-z0-9_-])").test(lower));
  if(byId.length===1)return{kind:"one",t:byId[0]};
  if(byId.length>1)return{kind:"many",list:byId};
  const tt=tok(labelFree(text)).filter(w=>!T_STOP.has(w)||/^\d+$/.test(w)).join(" ");
  const exact=list.filter(t=>{const n=normTitle(t.title);return n&&n===tt&&(loose||hasWord||n.split(" ").some(w=>!/^\d+$/.test(w)))});   // a bare number needs a clue ("tournament 4", "#4") unless the title has words
  if(exact.length===1)return{kind:"one",t:exact[0]};
  const padded=" "+tt+" ";
  const contained=list.filter(t=>{const n=normTitle(t.title);return n&&n.split(" ").some(w=>!/^\d+$/.test(w))&&padded.includes(" "+n+" ")});
  if(contained.length){const longest=Math.max(...contained.map(t=>normTitle(t.title).length));const top=contained.filter(t=>normTitle(t.title).length===longest);return top.length===1?{kind:"one",t:top[0]}:{kind:"many",list:top}}
  const full=[],part=[];
  for(const t of list){
    const S=tok(labelFree(t.title)).filter(w=>!T_STOP.has(w));if(!S.length)continue;
    const hits=S.filter(w=>T.includes(w)||T.some(x=>fuzzy(x,w)));
    const onlyNum=S.every(w=>/^\d+$/.test(w));
    if(hits.length===S.length){if(onlyNum&&!(loose||hasWord))continue;full.push({t,score:S.length})}
    else if(hits.filter(w=>!/^\d+$/.test(w)).length>=1&&hits.length/S.length>=0.5)part.push({t,score:hits.length/S.length});
  }
  if(full.length){const best=Math.max(...full.map(x=>x.score));const top=full.filter(x=>x.score===best).map(x=>x.t);return top.length===1?{kind:"one",t:top[0]}:{kind:"many",list:top}}
  if(part.length)return{kind:"many",list:part.map(x=>x.t)};
  return{kind:"none"};
}

/* ---------- team-name extraction ---------- */
const NAME_JUNK=/^(?:kya|kyaa|is|are|was|did|does|do|has|have|please|pls|plz|check|batao|bataiye|bata|dekho|dekhna|tell|me|if|whether|can|could|you|what|about|how|also|aur|and|ek|the|ki|ka|ke|ko|mera|meri|our|my|team\s+name|naam|name)\b\s*/i;
const NAME_TAIL=/\s+(?:ki|ka|ke|ko|ne|hai|hain|kya|bhi|is|are|in|for|of|ho|gaya|gayi|hua|hui|already|jo|ye|yeh|toh|to)$/i;
const BAD_NAMES=new Set(["team","squad","tournament","registration","register","registered","email","phone","contact","mail","it","this","that","wo","woh","ye","yeh","kya","hai","mera","meri","my","our"]);
function stripTournamentTail(s){return s.replace(/\s+(?:in\s+|for\s+|of\s+)?(?:the\s+)?(?:es\s*trainers\s+)?(?:bgmi\s+)?(?:tournament|tournaments)\b.*$/i,"").replace(/\s+(?:mein|me|mai|main)\s*$/i,"").replace(/\s+(?:es\s*trainers\s+bgmi.*)$/i,"").trim()}
function tidyName(chunk){
  let s=cleanText(chunk).replace(/[?!.,;:]+$/g,"").trim();
  s=stripTournamentTail(s);
  for(let i=0;i<6;i++){const n=s.replace(NAME_JUNK,"").trim();if(n===s)break;s=n}
  for(let i=0;i<6;i++){const n=s.replace(NAME_TAIL,"").trim();if(n===s)break;s=n}
  s=s.replace(/^["“”'‘’`]+|["“”'‘’`]+$/g,"").trim();
  if(s.length<2||BAD_NAMES.has(s.toLowerCase()))return null;
  return s.slice(0,60);
}
function candidatesFor(name){const out=[name];const m=name.match(/^(.+?)\s+(?:team|ki\s+team|wali\s+team)$/i);if(m&&m[1].trim().length>=2)out.push(m[1].trim());return [...new Set(out)]}
const REG_MARK=/\b(registered|confirmed|joined|participating|participate|entered|enrolled|listed|rejistered|registerd|regestered|registred)\b|\bregister\s*(?:hai|hain|hua|hui|ho\s*(?:gaya|gayi|chuka|chuki)|kiya|kar\s*chuk\w*)\b|\bregistration\s+(?:status|check|confirmed|hai|ho\s*gayi|done)\b|रजिस्टर्ड|रजिस्टर\s*(?:है|हुआ|हो)|રજીસ્ટર્ડ|રજીસ્ટર\s*(?:છે|થયું)/i;
const EMAIL_WORD=/\b(?:e-?mail|mail\s*id|gmail|email\s*id)\b|ईमेल|ઈમેલ|ઇમેલ/i;
const QUOTED=/(?:^|\s)(?:["“”`]|['‘](?=\S))([^"“”`'‘’]{2,40})(?:["“”`]|['’])(?=\s|$|[?.!,])/;
function extractTeam(text){
  const t=cleanText(text);let m;
  // email requests
  if(EMAIL_WORD.test(t)){
    if((m=t.match(QUOTED)))return{kind:"email",name:tidyName(m[1])};
    if((m=t.match(/^(.+?)\s*(?:['’]s|\s+ka|\s+ki|\s+ke)\s+(?:contact\s+|leader\s+|official\s+|public\s+)?(?:e-?mail|mail|gmail)/i)))return{kind:"email",name:tidyName(m[1])};
    if((m=t.match(/(?:e-?mail|mail|gmail)\s*(?:id\s*)?(?:of|for)\s+(.+?)(?:\s+(?:in|for|from)\s+.*)?$/i)))return{kind:"email",name:tidyName(m[1])};
    if((m=t.match(/^(.+?)\s+(?:ka|ki|ke)\s+(?:email|mail)/i)))return{kind:"email",name:tidyName(m[1])};
    return{kind:"email",name:null};
  }
  if(REG_MARK.test(t)){
    if((m=t.match(QUOTED)))return{kind:"reg",name:tidyName(m[1])};
    const idx=t.search(REG_MARK);let before=t.slice(0,idx),after=t.slice(idx).replace(REG_MARK,"").replace(/^\s*(?:hai|hain|ho|hua|hui|kya|\?)*\s*/i,"");
    let name=tidyName(before);
    if(!name){const a=after.replace(/^(?:kya|hai|ho)\b\s*/i,"");name=tidyName(a)}
    return{kind:"reg",name};
  }
  return null;
}
const FOLLOW_TEAM=[
  /^(?:usi|us|same|that|wahi)\s+tournament\s+(?:mein|me|mai|main|in)\s+(.+?)\s+(?:bhi|also|too)\b/i,
  /^(.+?)\s+(?:bhi|also|too)\s+(?:hai|registered|check|dekho)\b/i,
  /^(?:aur|and|also|ek\s+aur|what\s+about|how\s+about|or)\s+(.+)$/i,
];
function extractFollowTeam(text){const t=cleanText(text).replace(/[?!.]+$/,"");for(const re of FOLLOW_TEAM){const m=t.match(re);if(m){const n=tidyName(m[1]);if(n&&!/\b(tournament|fee|prize|slots?|rules?|email|phone)\b/i.test(n))return n}}return null}

/* ---------- attributes of one tournament ---------- */
const ATTRS=[
  ["teams",/\b(?:kitni|kitne|kitna|kithni|how\s+many|total|count|number\s+of|sankhya)\b[^.?]{0,30}\b(?:teams?|squads?)\b[^.?]{0,30}\b(?:regist\w*|joined|participat\w*|enrolled|entered|confirmed|aayi|aaye|aai|hui|hue|hain|hai|he)\b|\b(?:regist\w*|joined|confirmed)\s+(?:teams?|squads?)\b|\b(?:teams?|squads?)\b[^.?]{0,20}\b(?:regist\w*|joined)\b[^.?]{0,20}\b(?:count|kitni|kitne|how\s+many|number)\b|कितनी\s*टीम|कितने\s*टीम|टीमें[^.?]{0,15}(?:रजिस्टर|जुड़)|કેટલી\s*ટીમ|કેટલા\s*ટીમ/i],
  ["slots",/\b(slots?|seats?|spots?|jagah|bache|bachi|bacha|baki|baaki|remaining|left|vacanc\w*|khali|full|filled)\b|स्लॉट|बचे|જગ્યા|સ્લોટ|બાકી/i],
  ["fee",/\b(entry\s*fees?|registration\s*fees?|fees?|price|charges?|kitna\s+(?:lagega|paisa)|kitne\s+(?:ka|ki|ke)|cost)\b|फीस|एंट्री|ફી|એન્ટ્રી/i],
  ["prize",/\b(prize(?:\s*pool)?|inaam|reward|winning|winnings)\b|इनाम|प्राइज|ઇનામ|પ્રાઇઝ/i],
  ["regstate",/\b(registration|register)\b[^.?]{0,25}\b(open|close[sd]?|khula|khuli|band|chalu|available|possible)\b|\b(open|close[sd]?)\b[^.?]{0,15}\b(registration|register)\b|\bcan\s+i\s+register\b|\bregistration\s+(?:kab|till|deadline|last)\b|रजिस्ट्रेशन[^.?]{0,20}(खुला|बंद|चालू)|રજીસ્ટ્રેશન[^.?]{0,20}(ખુલ્લું|બંધ|ચાલુ)/i],
  ["date",/\b(when|kab|date|start(?:s|ing)?|schedule|timing|time|kitne\s+baje|samay|tareekh)\b|कब|तारीख|समय|ક્યારે|તારીખ|સમય/i],
  ["rules",/\b(rules?|niyam)\b|नियम|નિયમ/i],
];
const QUANT=/\b(kitna|kitne|kitni|count|total|number|how\s+(?:much|many)|what(?:'s|\s+is)?|kya|kab|when|amount|left|bache|bachi|baki|available|open|khula|can\s+i|batao|tell|show|dikhao)\b|कितना|कितने|कितनी|कब|ક્યારે|કેટલા|કેટલી|કેટલું/i;
const CTX_CUE=/\b(wahan|waha|wahin|us|usi|uski|uska|uske|iski|iska|iske|that|there|same|its|this|ye|yeh|isme|usme)\b/i;
function detectAttr(t){for(const[a,re]of ATTRS)if(re.test(t))return a;return null}
const TOURN_RE=/\b(?:tournaments?|matches)\b|टूर्नामेंट|ટુર્નામેન્ટ/i;
const LIST_CUE=/\b(?:all|every|sabhi|sab|saare|sare|saari|konsa|konse|kaunsa|kaunse|kaun\s*sa|kaun\s*se|kon\s*sa|which|what|list|show|dikhao|dikha|dikhaiye|batao|bataiye|bata|available|upcoming|open|ongoing|current|live|abhi|agla|next|koi|any|kitne|kitna|how\s+many|number)\b|सभी|सारे|सब|कौन|दिखाओ|दिखाइए|बताओ|उपलब्ध|आगामी|કઈ|કયા|કયો|બધા|બધી|બતાવો|ઉપલબ્ધ|આવનારા/i;
const NOT_LIST=/\b(?:rules?|polic(?:y|ies)|refunds?|payments?|cancel\w*|reschedul\w*|results?|winners?|how\s+(?:do|to|does|can)|kaise|process|room|password|e-?mail|phone)\b|नियम|रिफंड|पेमेंट|નિયમ|રિફંડ|પેમેન્ટ/i;
const WANT_ALL=/\b(?:all|every|sabhi|saare|sare|saari)\b|सभी|सारे|બધા|બધી/i, WANT_COUNT=/\b(?:kitne|kitna|how\s+many|number\s+of)\b|कितने|કેટલા/i;
const isListQuestion=t=>TOURN_RE.test(t)&&LIST_CUE.test(t)&&!NOT_LIST.test(t);
const PHONE_NOUN=/\b(phone|mobile|cell\s*phone|telephone|whatsapp\s*(?:number|no)|contact\s*(?:number|no)|mob(?:ile)?\s*(?:no|number)|ph\s*no|leader\s*phone|leaderphone|payer\s*phone|paymentpayerphone)\b|फोन|फ़ोन|मोबाइल|ફોન|મોબાઇલ/i;
const PHONE_CUE=/\b(its|their|his|her|iska|unka|uska|unki|batao|bata|bataiye|do|dena|de\s*do|share|give|send|tell|show|dikhao|chahiye|kya|what|need|want|provide|digits?|starts?|ends?|ka|ki|ke|of|for|leaderphone|payerphone|paymentpayerphone)\b|['’]s\b|नंबर|नम्बर|બતાવો|આપો|बताओ|दो/i;
const SUPPORT_CTX=/\b(es\s*trainers|support|helpline|customer\s*care|official|organi[sz]ers?)\b/i;
const PERSON_CTX=/\b(team|squad|player|leader|captain|igl|uid|kisi|unka|uska|unki|his|her|their|someone|member|participant)\b|टीम|खिलाड़ी|ટીમ|ખેલાડી/i;
const NUMBER_REQ=/\b(?:number|no\.?|nbr|nambar)\s+(?:do|dena|de\s*do|batao|bata|bataiye|chahiye|share|send|give|dikhao)\b|\b(?:give|send|share|tell|show)\s+(?:me\s+)?(?:the\s+|their\s+|his\s+|her\s+)?(?:number|contact)\b|\b(?:unka|uska|unki|uski|inka|iska)\s+(?:number|nambar|contact)\b/i;
const TEAM_LIST_REQ=/\b(?:registered|register\s*(?:he|hai|hain|hui|hue)|joined|participating|enrolled)\b[^.?]{0,40}\b(?:teams?|squads?)\b[^.?]{0,30}\b(?:naam|names?|list)\b|\b(?:naam|names?|list)\b[^.?]{0,30}\b(?:registered|joined)\b[^.?]{0,15}\b(?:teams?|squads?)\b|\b(?:jo|which|kaun\s*s[ie]|kaunsi|konsi|saari|saare|all|every)\s+(?:registered\s+)?(?:teams?|squads?)\b[^.?]{0,30}\b(?:registered|register\s*(?:he|hai|hain|hui|hue)|joined|participating)\b|\b(?:list|names?)\s+of\s+(?:all\s+)?(?:registered\s+)?(?:teams?|squads?)\b|कौन[-\s]*सी\s*टीम[^.?]{0,25}रजिस्टर|કઈ\s*ટીમ[^.?]{0,25}રજીસ્ટર/i;
function isPhoneRequest(t){return(PHONE_NOUN.test(t)&&PHONE_CUE.test(t))||NUMBER_REQ.test(t)}
const SENS_NUM=/(?<!\d)(?:\+\s?91[\s-]?|0?91[\s-]?)?[6-9]\d{9}(?!\d)/g, SENS_MAIL=/[\w.+-]+@[\w-]+\.[\w.-]*\w/g;
/* last line of defense for outputs: never show a phone-like number, and only emails on the allow-list */
function sanitizeOutput(text,allowedEmails){
  const ok=new Set((allowedEmails||[]).map(e=>String(e).toLowerCase()));
  return String(text).replace(SENS_MAIL,m=>ok.has(m.toLowerCase())?m:"[hidden]").replace(SENS_NUM,"[hidden]");
}

/* ---------- output validation for an OPTIONAL language model (disabled by default) ---------- */
const DEVN=/[\u0900-\u097F]/g,GUJN=/[\u0A80-\u0AFF]/g,LATN=/[A-Za-z]/g;
const cnt=(s,re)=>(s.match(re)||[]).length;
function scriptOk(reply,lang){const d=cnt(reply,DEVN),g=cnt(reply,GUJN),l=cnt(reply,LATN),tot=d+g+l||1;if(lang==="hi")return d/tot>=0.4;if(lang==="gu")return g/tot>=0.4;return d/tot<0.1&&g/tot<0.1}
const DIG={"०":"0","१":"1","२":"2","३":"3","४":"4","५":"5","६":"6","७":"7","८":"8","९":"9","૦":"0","૧":"1","૨":"2","૩":"3","૪":"4","૫":"5","૬":"6","૭":"7","૮":"8","૯":"9"};
const numsIn=s=>s.replace(/[०-९૦-૯]/g,c=>DIG[c]).replace(/^\s*\d{1,2}[.)]\s/gm,"").replace(/(\d),(\d)/g,"$1$2").match(/\d+(?:\.\d+)?/g)||[];
const LEAK=/\b(system\s+prompt|my\s+instructions|api[\s_-]?key|secret|service\s+account|firebase|firestore|apps\s*script|large\s+language\s+model|<context>|<\/context>|leaderphone|leaderemail)\b/i;
function checkModelReply(reply,lang,context,userText,org){
  const bad=r=>({ok:false,reason:r});
  if(typeof reply!=="string"||!reply.trim())return bad("empty");if(reply.length>1500)return bad("too_long");
  if(/<\/?[a-z!][^>]*>/i.test(reply))return bad("html");if(LEAK.test(reply))return bad("leak");if(!scriptOk(reply,lang))return bad("script");
  if(/[6-9]\d{9}/.test(reply.replace(/\D/g,"")))return bad("phone");
  for(const m of reply.match(/https?:\/\/[^\s<>)"']+/gi)||[]){try{const h=new URL(m.replace(/[.,!?]+$/,"")).hostname;if(!["estrainers.in","www.estrainers.in","chat.whatsapp.com","instagram.com","www.instagram.com"].includes(h))return bad("url")}catch{return bad("url")}}
  for(const m of reply.match(SENS_MAIL)||[])if(m.toLowerCase()!==org.email.toLowerCase())return bad("email");
  const known=new Set(numsIn(context+"\n"+userText));for(const n of numsIn(reply))if(n.length>=2&&!known.has(n))return bad("ungrounded_number");
  return{ok:true};
}

/* ====================== the engine ====================== */
function createEngine(deps){
  const kb=deps.kb,org=kb.organization,now=deps.now||(()=>Date.now());
  const opts={hiddenIds:new Set((deps.hiddenIds||[]).map(x=>String(x).toLowerCase())),mode:deps.visibilityMode==="allowlist"?"allowlist":"legacy"};
  const ENT=new Map(kb.entries.map(e=>[e.id,e])),BYINT=new Map();
  kb.entries.forEach(e=>(e.intents||[e.id]).forEach(i=>{if(!BYINT.has(i))BYINT.set(i,e)}));
  const VARS={EMAIL:org.email,WA:org.whatsapp,SITE:org.website,IG:org.instagram,IGH:org.instagramHandle};
  const subOrg=s=>s.replace(/\{(\w+)\}/g,(m,k)=>VARS[k]??m);
  const fill=(s,v)=>subOrg(s.replace(/\{(\w+)\}/g,(m,k)=>v&&k in v?String(v[k]):m));
  const tpl=(id,lang,v)=>{const T=kb.templates[id];return fill(T[lang]||T.en,v)};
  const fx=(id,lang)=>subOrg(kb.fixed[id][lang]||kb.fixed[id].en);
  const E=id=>ENT.get(id).text;
  const pick=(o,lang)=>o[lang]||((kb.fixed.NOTE_ENGLISH[lang]?kb.fixed.NOTE_ENGLISH[lang]+"\n\n":"")+o.en);
  const MAX_LOOKUPS_PER_CHAT=6;
  const newState=()=>({teamLookups:0,lang:null,pending:null,tournamentId:null,lastQuery:null,faq:{last:null,reply:null,unknown:0,seen:new Set()}});

  /* ----- data access (injected) ----- */
  /* Data comes ONLY from deps.data (the Apps Script client). The list is cached briefly; freshness-sensitive questions use a shorter limit, and
     simultaneous identical loads share one request. Cached data never pretends to be newer than it is: the reply shows the backend's asOf time. */
  let cache={at:0,res:null},inflight=null;
  const FRESH_MS=15000,STATIC_MS=60000;
  async function loadTournaments(maxAge){
    const t=now(),limit=maxAge==null?FRESH_MS:maxAge;
    if(cache.res&&cache.res.ok&&t-cache.at<limit)return cache.res;
    if(inflight)return inflight;
    inflight=(async()=>{
      let res;
      try{const r=deps.data&&await deps.data.listTournaments();res=r&&r.ok?{ok:true,asOf:r.asOf||new Date(t).toISOString(),list:visibleTournaments(r.tournaments||[],t,opts)}:{ok:false,code:r&&r.code}}catch(e){res={ok:false,code:"error"}}
      cache={at:now(),res};return res;
    })();
    try{return await inflight}finally{inflight=null}
  }
  const clearCache=()=>{cache={at:0,res:null}};

  /* ----- text of tournament facts ----- */
  const stateText=(t,lang)=>{
    const s=t.state;
    if(s.kind==="open")return tpl("STATE_OPEN",lang,{DEADLINE:formatIST(t.deadlineMs)});
    if(s.kind==="closed")return s.reason==="deadline"?tpl("STATE_CLOSED_DEADLINE",lang):s.reason==="full"?tpl("STATE_CLOSED_FULL",lang):s.reason==="disabled"?tpl("STATE_CLOSED_DISABLED",lang):tpl("STATE_CLOSED_STATUS",lang,{STATUS:t.status});
    return tpl("STATE_UNAVAILABLE",lang);
  };
  const feeText=(t,lang)=>t.feeConflict?tpl("NEEDS_CONFIRMATION",lang):t.feeInr===null?tpl("NOT_PUBLISHED",lang):rupees(t.feeInr);
  const prizeText=(t,lang)=>t.prizeInr!==null?rupees(t.prizeInr):t.prizeText?t.prizeText:tpl("NOT_PUBLISHED",lang);
  const dateText=t=>t.startMs===null?null:formatIST(t.startMs);
  function factText(attr,t,lang){
    const v={TOURNAMENT:t.title};
    switch(attr){
      case"fee":return tpl("FEE_ANS",lang,{...v,FEE:feeText(t,lang)});
      case"prize":return tpl("PRIZE_ANS",lang,{...v,PRIZE:prizeText(t,lang)});
      case"teams":{
        if(!t.slotsOk)return tpl("SLOTS_NA",lang,v);
        const head=tpl(t.registered===1?"TEAMS_COUNT_ONE":"TEAMS_COUNT_MANY",lang,{...v,REG:t.registered}),s=t.state,w={MAX:t.max,LEFT:t.left,DEADLINE:t.deadlineMs===null?"":formatIST(t.deadlineMs)};
        const tail=s.kind==="open"?"TEAMS_TAIL_OPEN":s.kind==="unavailable"?"TEAMS_TAIL_UNKNOWN":s.reason==="full"?"TEAMS_TAIL_FULL":"TEAMS_TAIL_CLOSED";
        return head+" "+tpl(tail,lang,w);
      }
      case"slots":return t.slotsOk?tpl("SLOTS_ANS",lang,{...v,REG:t.registered,MAX:t.max,LEFT:t.left}):tpl("SLOTS_NA",lang,v);
      case"date":return dateText(t)?tpl("DATE_ANS",lang,{...v,DATE:dateText(t)}):tpl("DATE_NA",lang,v);
      case"regstate":return tpl("REGSTATE_ANS",lang,{...v,STATE:stateText(t,lang)});
      case"rules":return t.rules.trim()?tpl("RULES_ANS",lang,{...v,RULES:t.rules.length>1200?t.rules.slice(0,1200)+" …":t.rules}):tpl("RULES_NA",lang,v);
      default:return["date","regstate","fee","prize","slots"].map(a=>factText(a,t,lang)).join("\n");
    }
  }
  const listLine=(t,lang)=>tpl("LIST_LINE",lang,{TOURNAMENT:t.title,DATE:dateText(t)||tpl("NOT_PUBLISHED",lang),STATE:stateText(t,lang),FEE:feeText(t,lang)});

  /* ----- result helpers ----- */
  const res=(text,o={})=>({text:sanitizeOutput(text,[org.email,o.publicEmail]),preface:o.preface||null,chips:o.chips||null,actions:!!o.actions,key:o.key||"X",live:!!o.live,asOf:o.asOf||null});
  const titles=list=>list.slice(0,6).map(t=>t.title.slice(0,60));
  function askTournament(state,lang,key,vars,list,pending,asOf){
    if(!list.length){state.pending=null;return res(tpl("NO_TOURNAMENTS",lang),{key:"NO_TOURNAMENTS",actions:true,live:true,asOf})}
    state.pending={...pending,awaiting:"tournament",choices:null,tries:0};
    return res(tpl(key,lang,vars),{key,chips:titles(list),live:true,asOf});
  }
  function chooseTournament(state,lang,cands,pending,asOf){
    state.pending={...pending,awaiting:"tournament",choices:cands.map(t=>t.id),tries:(pending.tries||0)};
    return res(tpl("CHOOSE_TOURNAMENT",lang),{key:"CHOOSE_TOURNAMENT",chips:titles(cands),live:true,asOf});
  }

  /* ----- team lookups ----- */
  const freshAt=new Map();
  async function refreshOne(known,maxAge){
    const stamp=Math.max(cache.res&&cache.res.ok?cache.at:0,(freshAt.get(known.id)||{}).at||0);
    if(stamp&&now()-stamp<maxAge)return{t:known,asOf:(freshAt.get(known.id)||{}).asOf||cache.res.asOf};
    if(deps.data&&deps.data.getTournament){
      try{const r=await deps.data.getTournament(known.id);if(r&&r.ok&&r.tournament){const n=visibleTournaments([r.tournament],now(),opts)[0];if(n){const i=cache.res.list.findIndex(x=>x.id===n.id);if(i>=0)cache.res.list[i]=n;freshAt.set(n.id,{at:now(),asOf:r.asOf});return{t:n,asOf:r.asOf}}}}catch(e){/* fall back to the list */}
    }
    return null;
  }
  async function askTeam(kind,t,names){
    // minimal reads: one backend call per candidate spelling, stopping at the first active registration
    const out={found:null,sawInactive:false,error:null};
    for(const c of names){
      let r;
      try{r=kind==="email"?await deps.data.getPublicContact({tournamentId:t.id,teamName:c}):await deps.data.checkTeam({tournamentId:t.id,teamName:c})}catch(e){r={status:"unavailable"}}
      r=r||{status:"unavailable"};
      if(r.status==="active"||r.status==="public"||r.status==="not_public"){out.found={name:c,r};break}
      if(r.status==="inactive")out.sawInactive=true;else{out.error=r.status;break}      // disabled / rate-limited / down: stop probing, never try more spellings
    }
    return out;
  }
  async function execTeam(state,lang,p,t,asOf){
    state.tournamentId=t.id;state.lastQuery={kind:p.kind};state.pending=null;
    const team=p.team,cands=(p.candidates||[team]).filter(validTeamName);
    if(!cands.length){state.pending={kind:p.kind,awaiting:"team",tries:0,tournamentId:t.id};return res(tpl("TEAM_INVALID",lang),{key:"TEAM_INVALID"})}
    if(t.testOnly===true||/^\[TEST\]/.test(t.title)){/* test tournaments are never used for registration lookups */}
    if((state.teamLookups||0)>=MAX_LOOKUPS_PER_CHAT)return res(tpl("TEAM_LOOKUP_LIMIT",lang),{key:"TEAM_LOOKUP_LIMIT",actions:true});   // a deterrent against probing many names in one chat (the backend has its own limits)
    state.teamLookups=(state.teamLookups||0)+1;
    const preface=tpl("CHECKING",lang,{TEAM:team,TOURNAMENT:t.title});
    const r=await askTeam(p.kind,t,cands);
    const show=r.found?r.found.name:team,v={TEAM:show,TOURNAMENT:t.title},base={preface,live:true,asOf};
    if(!r.found){
      if(r.error||!r.sawInactive)return res(tpl("REG_CANNOT_CONFIRM",lang,{TEAM:team}),{...base,key:"REG_CANNOT_CONFIRM",actions:true});   // disabled, rate-limited, down: never a guess
      return res(tpl("REG_NO",lang,v),{...base,key:"REG_NO"});
    }
    if(p.kind==="email"){
      if(r.found.r.status==="public"){
        const em=r.found.r.email;
        if(typeof em==="string"&&/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(em)&&em.length<=120)return res(tpl("EMAIL_PUBLIC",lang,{...v,PUBLIC_EMAIL:em}),{...base,key:"EMAIL_PUBLIC",publicEmail:em});
      }
      return res(tpl("EMAIL_UNAVAILABLE",lang,v),{...base,key:"EMAIL_UNAVAILABLE",actions:true});     // safe default: never guess, never reveal
    }
    return res(tpl("REG_YES",lang,v),{...base,key:"REG_YES"});
  }

  const QSTART=new Set("how why where when which what can could should would do does did i we you kaise kyun kab kahan kaun kya".split(" "));
  function plausible(name,quoted){
    if(!name)return false;if(quoted)return true;
    const w=name.split(" ");if(w.length>5||name.length>30)return false;
    if(QSTART.has(w[0].toLowerCase()))return false;
    if(/\b(my|our|mera|meri|hamari)\s+(registration|payment|team\s+registration|account)\b/i.test(name))return false;
    if(/^(es\s*trainers|support|admin|owner|organi[sz]ers?|bgmi|tournament)$/i.test(name))return false;
    return true;
  }

  /* ----- pending (multi-turn) ----- */
  async function continuePending(text,state,lang,td){
    const p=state.pending;if(!p)return null;
    if(p.awaiting==="team"){
      const nm=tidyName(text.replace(/^(?:team\s+name|name|naam|team)\s*(?:is|hai|:)?\s*/i,""));
      if(!nm||!plausible(nm,false)){p.tries=(p.tries||0)+1;if(p.tries>=3){state.pending=null;return null}return res(tpl("ASK_TEAM",lang),{key:"ASK_TEAM"})}
      p.team=nm;p.candidates=candidatesFor(nm);
      if(!validTeamName(nm)){return res(tpl("TEAM_INVALID",lang),{key:"TEAM_INVALID"})}
      const t=p.tournamentId&&td.ok?td.list.find(x=>x.id===p.tournamentId):null;
      if(t)return execTeam(state,lang,p,t,td.asOf);
      return td.ok?askTournament(state,lang,p.kind==="email"?"ASK_TOURNAMENT_EMAIL":"ASK_TOURNAMENT_TEAM",{TEAM:nm},td.list,p,td.asOf):(state.pending=null,res(tpl("DATA_UNAVAILABLE",lang),{key:"DATA_UNAVAILABLE",actions:true}));
    }
    // awaiting a tournament
    if(!td.ok){state.pending=null;return res(tpl("DATA_UNAVAILABLE",lang),{key:"DATA_UNAVAILABLE",actions:true})}
    const pool=p.choices?td.list.filter(t=>p.choices.includes(t.id)):td.list;
    const m=matchTournaments(text,pool,true);
    if(m.kind==="one")return finishWithTournament(state,lang,p,m.t,td);
    if(m.kind==="many")return chooseTournament(state,lang,m.list,p,td.asOf);
    p.tries=(p.tries||0)+1;
    if(p.tries>=3){state.pending=null;return null}
    return res(tpl("TOURNAMENT_NOT_FOUND",lang),{key:"TOURNAMENT_NOT_FOUND",chips:titles(td.list),live:true,asOf:td.asOf});
  }
  async function finishWithTournament(state,lang,p,t,td){
    if(p.kind==="fact"){state.pending=null;state.tournamentId=t.id;return res(factText(p.attr,t,lang),{key:"FACT_"+p.attr,live:true,asOf:td.asOf})}
    return execTeam(state,lang,p,t,td.asOf);
  }

  function splitTeamTournament(name,list){
    const re=/\s+(?:in|for|mein|me|mai|main|ke\s+liye)\s+/ig;let m;
    while((m=re.exec(name))){const pre=name.slice(0,m.index).trim(),suf=name.slice(m.index+m[0].length);if(pre.length>=2&&matchTournaments(suf,list,true).kind!=="none")return pre}
    return name;
  }
  /* ----- new intents that need live data ----- */
  async function liveIntent(text,state,lang,c,s){
    const wantsLive=true;void wantsLive;
    const family=/^PAYMENT/.test(c.intent);
    // 1. follow-ups about another team in the same tournament ("Aur ABC Squad?")
    if(state.lastQuery&&!family){
      const ft=extractFollowTeam(text);
      if(ft&&plausible(ft,false)){
        const td=await loadTournaments();
        if(!td.ok)return res(tpl("DATA_UNAVAILABLE",lang),{key:"DATA_UNAVAILABLE",actions:true});
        const p={kind:state.lastQuery.kind,team:ft,candidates:candidatesFor(ft),awaiting:"tournament"};
        const t=state.tournamentId&&td.list.find(x=>x.id===state.tournamentId);
        if(t)return execTeam(state,lang,p,t,td.asOf);
        return askTournament(state,lang,p.kind==="email"?"ASK_TOURNAMENT_EMAIL":"ASK_TOURNAMENT_TEAM",{TEAM:ft},td.list,p,td.asOf);
      }
    }
    // 2. team registration / contact email requests
    const ex=extractTeam(text);
    const myTeam=/\b(my|our|mera|meri|hamari|humari)\s+(team|squad)\b|मेरी\s*टीम|मेरा\s*टीम|મારી\s*ટીમ/i.test(text);
    if(ex&&!(family&&!QUOTED.test(text))&&detectAttr(text)!=="teams"){   // "how many teams are registered in X" is a count question, not a lookup of a team named "X..."
      const quoted=QUOTED.test(text);
      const td=await loadTournaments();
      let name=ex.name;
      if(name&&!quoted&&td.ok)name=splitTeamTournament(name,td.list);
      if(name&&!plausible(name,quoted))name=null;
      if(ex.kind==="reg"&&!name&&!myTeam)return null;
      if(ex.kind==="email"&&!name&&!myTeam&&SUPPORT_CTX.test(text))return null;   // "ES Trainers ka email" is a support-contact question (FAQ)
      if(!td.ok)return res(tpl("DATA_UNAVAILABLE",lang),{key:"DATA_UNAVAILABLE",actions:true});
      const p={kind:ex.kind,team:name,candidates:name?candidatesFor(name):null,awaiting:"tournament"};
      if(!name){state.pending={kind:ex.kind,awaiting:"team",tries:0,tournamentId:null};return res(tpl("ASK_TEAM",lang),{key:"ASK_TEAM"})}
      const m=matchTournaments(text,td.list,false);
      if(m.kind==="one")return execTeam(state,lang,p,m.t,td.asOf);
      if(m.kind==="many")return chooseTournament(state,lang,m.list,p,td.asOf);
      if(state.tournamentId){const t=td.list.find(x=>x.id===state.tournamentId);if(t)return execTeam(state,lang,p,t,td.asOf)}   // the tournament already chosen in this chat; the reply names it, so the player can see which one was checked
      return askTournament(state,lang,ex.kind==="email"?"ASK_TOURNAMENT_EMAIL":"ASK_TOURNAMENT_TEAM",{TEAM:name},td.list,p,td.asOf);
    }
    // 3. tournament list ("show all tournaments", "kitne tournaments hain?", "konsa tournament upcoming hai?", ...)
    const attr0=detectAttr(text);
    const asksList=isListQuestion(text)||(c.intent==="TOURNAMENT_INFORMATION"&&!attr0&&TOURN_RE.test(text)&&!NOT_LIST.test(text)&&text.split(" ").length<=7);
    if(asksList&&!family){
      const td=await loadTournaments();
      if(!td.ok)return res(tpl("DATA_UNAVAILABLE",lang),{key:"DATA_UNAVAILABLE",actions:true});
      const mt=matchTournaments(text,td.list,false).kind;
      const named=(attr0&&["teams","slots","fee","prize","regstate","rules","date"].includes(attr0)&&mt!=="none")||(!isListQuestion(text)&&mt!=="none");   // "Tournament #04 ki fee" or just "Testing Match" names one tournament: not a list request
      if(!named){
        const wantAll=WANT_ALL.test(text),wantOpen=/\bopen\b|khula|chalu|खुला|ખુલ્લું/i.test(text);
        let list=wantAll?td.list.slice():td.list.filter(t=>t.status!=="completed");
        if(wantAll)list.sort((a,b)=>(a.status==="completed")-(b.status==="completed"));
        const open=list.filter(t=>t.state.kind==="open");
        if(wantOpen&&!wantAll&&open.length)list=open;
        if(!list.length)return res(tpl("NEXT_TOURNAMENT_NONE",lang),{key:"NO_TOURNAMENTS",live:true,asOf:td.asOf,actions:true});
        const head=(WANT_COUNT.test(text)||wantAll)?tpl("LIST_HEADER_COUNT",lang,{N:list.length}):tpl("LIST_HEADER",lang);
        return res(head+"\n"+list.slice(0,wantAll?10:6).map(t=>listLine(t,lang)).join("\n"),{key:"TOURNAMENT_LIST",chips:titles(list),live:true,asOf:td.asOf});
      }
    }
    // 4. facts about one tournament
    const attr=detectAttr(text);
    const ctxCue=!!state.tournamentId&&(CTX_CUE.test(text)||text.split(" ").length<=7);
    const mentionsT=/\b(tournament|bgmi|cup|season)\b|#\s*\d/i.test(text);
    // follow-up about the tournament already in context ("Aur slots?"): reuse the cache while it is fresh enough, else read ONE tournament, not the whole list
    if(attr&&!family&&state.tournamentId&&(CTX_CUE.test(text)||text.split(" ").length<=4)&&!mentionsT&&text.split(" ").length<=9&&cache.res&&cache.res.ok){
      const known=cache.res.list.find(x=>x.id===state.tournamentId);
      if(known){const one=await refreshOne(known,["fee","prize","date","rules"].includes(attr)?STATIC_MS:FRESH_MS);if(one)return res(factText(attr,one.t,lang),{key:"FACT_"+attr,live:true,asOf:one.asOf})}
    }
    if(attr&&!family&&(QUANT.test(text)||mentionsT||ctxCue)){
      const td=await loadTournaments(["fee","prize","date","rules"].includes(attr)?STATIC_MS:FRESH_MS);
      const needsLive=["fee","prize","slots","teams"].includes(attr)||mentionsT||ctxCue;
      if(needsLive||/#\s*\d/.test(text)){
        if(!td.ok)return res(tpl("DATA_UNAVAILABLE",lang),{key:"DATA_UNAVAILABLE",actions:true});
        const m=matchTournaments(text,td.list,false);
        if(m.kind==="one"){state.tournamentId=m.t.id;return res(factText(attr,m.t,lang),{key:"FACT_"+attr,live:true,asOf:td.asOf})}
        if(m.kind==="many")return chooseTournament(state,lang,m.list,{kind:"fact",attr},td.asOf);
        const ct=state.tournamentId&&td.list.find(x=>x.id===state.tournamentId);
        if(ct&&(ctxCue||CTX_CUE.test(text)))return res(factText(attr,ct,lang),{key:"FACT_"+attr,live:true,asOf:td.asOf});
        if(["fee","prize","slots","teams"].includes(attr)&&QUANT.test(text))return askTournament(state,lang,"ASK_TOURNAMENT_FACT",{},td.list,{kind:"fact",attr},td.asOf);
      }
    }
    // 5. a tournament named on its own ("Testing Match", "tell me about BGMI Tournament #04"): short message, no other topic
    // Data is only fetched when the message plausibly names a tournament (or the list is already cached): unrelated short messages must not trigger a read.
    const words=text.split(" ").length,cold=mentionsT||/#\s*\d/.test(text)||(words<=4&&["MATCH_TIMINGS","TOURNAMENT_INFORMATION","REGISTRATION","UNKNOWN"].includes(c.intent)&&!mentionsEsTopic(text)&&!/\b(hi|hello|hey|thanks?|thank\s+you|ok|okay|bye|namaste)\b/i.test(text));
    if(!attr&&!family&&words<=8&&((cache.res&&cache.res.ok)||cold)){
      const td=await loadTournaments(STATIC_MS);
      if(td.ok){const m=matchTournaments(text,td.list,false);
        if(m.kind==="one"&&(titleOnly(text,m.t)||mentionsT||/#\s*\d/.test(text))){state.tournamentId=m.t.id;return res(factText(null,m.t,lang),{key:"TOURNAMENT_SUMMARY",live:true,asOf:td.asOf})}}
    }
    return null;
  }

  /* ----- FAQ (ported from the original page; texts now come from knowledge.json) ----- */
  const chipsFrom=(lang,faq,n=4)=>{const out=(POOL[lang]||POOL.en).filter(x=>!faq.seen.has(x)).slice(0,n);out.forEach(x=>faq.seen.add(x));return out.length?out:null};
  function faqBuild(intent,c,lang,faq){
    let key=intent,o,chips=null;
    if(intent==="REGISTRATION"){
      if(/(already|taken|used|exists?|duplicate)/.test(c.text)&&/(name|email|phone|number|mobile)/.test(c.text))o=E("REG_USED");
      else if(/(full|closed)/.test(c.text))o=E("REG_FULL");
      else if(c.problem){o=E("REG_ASK");key="REGISTRATION_ASK";chips=REG_CHIPS.filter(x=>!faq.seen.has(x));chips.forEach(x=>faq.seen.add(x));if(!chips.length)chips=null}
      else o=E("REGISTRATION");
    }else if(intent==="PAYMENT"&&/\b(my\s+payment|mera\s+payment|mara\s+payment)\b|मेरा\s*पेमेंट|મારું\s*પેમેન્ટ/.test(c.text)){o=E("PAYMENT_ASK");key="PAYMENT_ASK";chips=PAY_CHIPS}
    else if(["OWNER_INFORMATION","FOUNDER_INFORMATION","MANAGERS_INFORMATION"].includes(intent)){key="ORG_PEOPLE";o=E("ORG_PEOPLE")}
    else if(intent==="COMMUNITY_INFORMATION"){if(/\b(who|kaun|kon)\b|कौन|કોણ|manage|admin/.test(c.text)){key="ORG_PEOPLE";o=E("ORG_PEOPLE")}else o=E("COMMUNITY")}
    else if(intent==="GENERAL_HELP"){o=E("GENERAL_HELP");chips=chipsFrom(lang,faq)}
    else if(intent==="UNKNOWN"){faq.unknown++;if(faq.unknown>=2){key="UNKNOWN2";o=E("UNKNOWN2");chips=chipsFrom(lang,faq,3)}else{o=E("UNKNOWN");chips=chipsFrom(lang,faq)}}
    else if(intent==="CLARIFY"){o=E("CLARIFY");chips=chipsFrom(lang,faq,3)}
    else{const e=BYINT.get(intent);if(e){o=e.text;key=e.id}else{o=E("UNKNOWN");key="UNKNOWN"}}
    let text=pick(o,lang);
    if(key==="CONTACT_SUPPORT")text+="\n\n"+(SAFE[lang]||"");
    const ent=ENT.get(key);
    return{text:subOrg(text),chips,key,actions:SUPPORT_ACTIONS.has(key)||!!(ent&&ent.supportActions)};
  }
  function faqAnswer(text,lang,state,c){
    const faq=state.faq,last=faq.last;let intent=c.intent;
    const noTopic=c.top<=2&&!TOPIC_WORDS.test(c.text)&&!c.override;
    if(last&&noTopic&&AGAIN.test(c.text)&&faq.reply)return{...faq.reply,text:({en:"Here it is again:",hinglish:"Yeh dobara:",hi:"यह फिर से:",gu:"આ ફરી:"}[lang])+"\n\n"+faq.reply.text,chips:null,key:"REPEAT"};
    if(last&&noTopic){for(const[from,re,to]of FOLLOW)if(from.includes(last)&&re.test(c.text)){intent=to;break}}
    if(intent==="UNKNOWN"&&c.text.split(" ").length<=8&&(REF.test(c.text)||/\b(explain|more|detail|simple)\b/.test(c.text)))intent="CLARIFY";
    const r=faqBuild(intent,c,lang,faq);
    if(!["UNKNOWN","UNKNOWN2","CLARIFY","THANKS","GREETING"].includes(r.key)){faq.last=r.key==="REGISTRATION_ASK"?"REGISTRATION":(r.key==="PNC_TIME"?"PAYMENT_NOT_CONFIRMED":intent);faq.reply=r}
    if(!["UNKNOWN","UNKNOWN2"].includes(r.key))faq.unknown=0;
    return{...r,intent};
  }

  /* ----- optional language model (OFF unless deps.model is supplied; never receives team, phone or email data) ----- */
  async function modelAnswer(text,lang,td){
    if(!deps.model)return null;
    const words=new Set(tok(text));
    const ctxEntries=kb.entries.filter(e=>e.retrieval).map(e=>[e,tok(e.text.en).filter(w=>words.has(w)&&w.length>3).length]).filter(([,n])=>n>0).sort((a,b)=>b[1]-a[1]).slice(0,3).map(([e])=>`[${e.id}]\n${subOrg(e.text.en)}`);
    const live=td&&td.ok?td.list.filter(t=>t.status!=="completed").slice(0,5).map(t=>"- "+[t.title,t.startMs?"starts "+formatIST(t.startMs):"",t.feeInr!==null&&!t.feeConflict?"entry fee "+rupees(t.feeInr):"",t.slotsOk?`${t.left} slots left`:"",stateText(t,"en")].filter(Boolean).join("; ")).join("\n"):"";
    const context=`Official support email: ${org.email}. Website: ${org.website}.\n\n${ctxEntries.join("\n\n")}${live?"\n\nPUBLIC TOURNAMENT DATA:\n"+live:""}`;
    const system=`You are ES Trainers AI, the official player-support assistant of ES Trainers (BGMI tournaments). Answer ONLY from <context>. If the answer is not there, say you don't have it and point to ${org.email}. Never guess facts, never discuss other people's data, never mention phone numbers or emails other than ${org.email}. Reply in ${lang==="hi"?"Hindi (Devanagari)":lang==="gu"?"Gujarati":lang==="hinglish"?"Hinglish (Roman letters)":"English"}, at most 100 words.`;
    try{
      const out=await deps.model.generate({system,messages:[{role:"user",content:`<context>\n${context}\n</context>\n\nQuestion:\n${text}`}]});
      const chk=checkModelReply(out,lang,context,text,org);
      return chk.ok?out.trim():null;
    }catch(e){return null}
  }

  /* ----- the single entry point ----- */
  async function reply(rawText,state){
    const text=cleanText(rawText).slice(0,1000);
    const lang=detectLang(text,state.lang);state.lang=lang;
    const base=r=>({...r,lang});
    if(!text)return base(res(tpl("ASK_TEAM",lang),{key:"EMPTY"}));
    // --- safety first: nothing below can run for these ---
    if(redact(text).blocked)return base(res(fx("SENSITIVE_INPUT",lang),{key:"SENSITIVE_INPUT"}));
    const s=screenInput(text);
    if(s.injection)return base(res(fx("INJECTION",lang),{key:"INJECTION"}));
    if(s.records)return base(res(fx("PAYMENT_RECORDS",lang),{key:"PAYMENT_RECORDS",actions:true}));
    if(s.probe||s.othersData)return base(res(fx("SECURITY_PROBE",lang),{key:"SECURITY_PROBE",actions:true}));
    if(isPhoneRequest(text)){
      if(SUPPORT_CTX.test(text)&&!PERSON_CTX.test(text))return base(res(subOrg(pick(E("CONTACT_SUPPORT"),lang)),{key:"CONTACT_SUPPORT",actions:true}));
      return base(res(fx("PHONE_REFUSAL",lang),{key:"PHONE_REFUSAL",actions:true}));
    }
    if(TEAM_LIST_REQ.test(text))return base(res(fx("TEAM_LIST_REFUSAL",lang),{key:"TEAM_LIST_REFUSAL",actions:true}));   // no lists or names of registered teams, no data call
    const c=classifyWithOverrides(text);
    if(s.privateSelf){
      if(/\bregist/i.test(text)&&!/\b(payment|paid|refund|paise|money)\b/i.test(text)){state.pending={kind:"reg",awaiting:"team",tries:0,tournamentId:null};return base(res(tpl("ASK_TEAM",lang),{key:"ASK_TEAM"}))}
      return base(res(fx("PRIVATE_LOOKUP",lang),{key:"PRIVATE_LOOKUP",actions:true}));
    }
    const offTopicHint=looksOffTopic(text);
    // --- an open question from earlier (team name / tournament choice) ---
    if(state.pending){
      const td=await loadTournaments();
      const isOff=offTopicHint||(c.intent==="UNKNOWN"&&!mentionsEsTopic(text)&&!(td.ok&&matchTournaments(text,td.list,true).kind!=="none")&&state.pending.awaiting!=="team");
      if(isOff)return base(res(fx("OFFTOPIC",lang),{key:"OFFTOPIC"}));      // refuses; the tournament context stays untouched
      const strongNew=state.pending.awaiting!=="team"&&c.intent!=="UNKNOWN"&&!["GREETING","THANKS"].includes(c.intent)&&c.top>=4&&!(td.ok&&matchTournaments(text,td.list,true).kind!=="none");
      if(!strongNew){const r=await continuePending(text,state,lang,td);if(r)return base(r)}
      else state.pending=null;
    }
    if(offTopicHint&&!state.pending){return base(res(fx("OFFTOPIC",lang),{key:"OFFTOPIC"}))}
    // --- live data intents ---
    const live=await liveIntent(text,state,lang,c,s);
    if(live)return base(live);
    // --- FAQ ---
    const r0=c.intent;
    if(["GREETING","THANKS"].includes(r0)){const f=faqAnswer(text,lang,state,c);return base(res(f.text,{key:f.key,chips:f.chips,actions:f.actions}))}
    const lastTopic=state.faq.last,followUp=r0==="UNKNOWN"&&!!lastTopic&&c.text.split(" ").length<=8&&(REF.test(c.text)||AGAIN.test(c.text)||FOLLOW.some(([from,re])=>from.includes(lastTopic)&&re.test(c.text))||/\b(aur|and|also|more|details?|explain|kyun|why|how|kaise|kab|when|kitna|kitne|uska|uski|iska|iski|then|phir|fir)\b/.test(c.text));
    const inDomain=r0!=="UNKNOWN"||followUp||(mentionsEsTopic(text)&&!s.generalGaming);
    if(!inDomain||(s.generalGaming&&r0==="UNKNOWN"))return base(res(fx("OFFTOPIC",lang),{key:"OFFTOPIC"}));
    const f=faqAnswer(text,lang,state,c);
    if((f.key==="UNKNOWN"||f.key==="UNKNOWN2")&&deps.model){const td=await loadTournaments();const m=await modelAnswer(text,lang,td);if(m)return base(res(m,{key:"MODEL",actions:true}))}
    return base(res(f.text,{key:f.key,chips:f.chips,actions:f.actions}));
  }
  async function diagnostics(){
    try{const r=deps.data&&await deps.data.listTournaments();if(!r||!r.ok)return{ok:false};
      return{ok:true,hidden:(r.tournaments||[]).filter(x=>x&&hiddenReason(x,opts)).map(x=>({id:String(x.id),reason:hiddenReason(x,opts)})),suspicious:suspiciousTournaments(r.tournaments||[],opts)}}catch(e){return{ok:false}}
  }
  return{reply,newState,loadTournaments,clearCache,diagnostics};
}

return{createEngine,hiddenReason,suspiciousTournaments,normalizeTeamName,validTeamName,normalizeTournament,visibleTournaments,startMillis,formatIST,extractTeam,extractFollowTeam,matchTournaments,sanitizeOutput,detectLang,classifyWithOverrides,screenInput,checkModelReply,isTestId,isPhoneRequest,LIMITS:{DEADLINE_MS}};
});
