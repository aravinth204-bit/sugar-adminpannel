import { useEffect, useSyncExternalStore } from "react";

export type Language = "en" | "ta";

const STORAGE_KEY = "app-language";
const listeners = new Set<() => void>();
// Starts as English to match the server-rendered page; useLanguage loads the
// saved choice right after.
let language: Language = "en";

function apply(next: Language) {
  language = next;
  document.documentElement.lang = next;
  listeners.forEach((listener) => listener());
}

export function setLanguage(next: Language) {
  try {
    window.localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Storage can be unavailable in private mode; the choice then lasts until reload.
  }
  apply(next);
}

/** Current language. The component that calls this re-renders when it changes. */
export function useLanguage(): Language {
  useEffect(() => {
    try {
      if (window.localStorage.getItem(STORAGE_KEY) === "ta") apply("ta");
    } catch {
      // See setLanguage.
    }
  }, []);
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => language,
    () => "en",
  );
}

/** For Intl date formatting. Digits stay 0-9 in both languages. */
export function dateLocale() {
  return language === "ta" ? "ta-IN-u-nu-latn" : "en-IN";
}

/**
 * Text in the current language. The English text is the key, so a missing
 * translation shows English. "{name}" parts are filled from `values`.
 */
export function t(text: string, values: Record<string, string | number> = {}) {
  const template = (language === "ta" && TAMIL[text]) || text;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in values ? String(values[name]) : match,
  );
}

const TAMIL: Record<string, string> = {
  "Unavailable":
    "கிடைக்கவில்லை",
  "Settled":
    "பாக்கி இல்லை",
  "Today":
    "இன்று",
  "Yesterday":
    "நேற்று",
  "Sale saved ✓":
    "விற்பனை சேமிக்கப்பட்டது ✓",
  "Home":
    "முகப்பு",
  "Customers":
    "வாடிக்கையாளர்கள்",
  "People":
    "நபர்கள்",
  "Dues & Payments":
    "பாக்கி & வரவு",
  "Dues":
    "பாக்கி",
  "Sales":
    "விற்பனை",
  "Stock":
    "இருப்பு",
  "Unable to load customer records.":
    "வாடிக்கையாளர் விவரங்களை ஏற்ற முடியவில்லை.",
  "Unable to load stock records.":
    "இருப்பு விவரங்களை ஏற்ற முடியவில்லை.",
  "Unable to load sales history.":
    "விற்பனை பட்டியலை ஏற்ற முடியவில்லை.",
  "Unable to load transaction history.":
    "கணக்கு விவரங்களை ஏற்ற முடியவில்லை.",
  "Unable to load this day.":
    "இந்த நாளின் கணக்கை ஏற்ற முடியவில்லை.",
  "Unable to sign in.":
    "உள்நுழைய முடியவில்லை.",
  "Invalid login credentials":
    "மின்னஞ்சல் அல்லது கடவுச்சொல் தவறு.",
  "Close without saving?":
    "சேமிக்காமல் மூடவா?",
  "What you typed will be lost.":
    "நீங்கள் உள்ளிட்டது அழிந்துவிடும்.",
  "Keep typing":
    "தொடரவும்",
  "Install app":
    "செயலியை நிறுவு",
  "In Safari, tap the Share button, then “Add to Home Screen”.":
    "Safari-இல் Share பொத்தானை அழுத்தி, “Add to Home Screen” தேர்ந்தெடுங்கள்.",
  "Customer added ✓":
    "வாடிக்கையாளர் சேர்க்கப்பட்டார் ✓",
  "Customer details updated successfully.":
    "வாடிக்கையாளர் விவரம் மாற்றப்பட்டது.",
  "Customer details updated.":
    "வாடிக்கையாளர் விவரம் மாற்றப்பட்டது.",
  "Customer name is required.":
    "வாடிக்கையாளர் பெயர் தேவை.",
  "Enter a valid 10-digit phone number.":
    "சரியான 10 இலக்க தொலைபேசி எண்ணை உள்ளிடவும்.",
  "Enter a valid 10-digit phone number for the new customer.":
    "புதிய வாடிக்கையாளருக்கு சரியான 10 இலக்க எண்ணை உள்ளிடவும்.",
  "duplicate key value violates unique constraint \"customers_phone_unique\"":
    "இந்த தொலைபேசி எண் வேறு வாடிக்கையாளருக்கு ஏற்கனவே உள்ளது.",
  "Select a customer.":
    "வாடிக்கையாளரைத் தேர்ந்தெடுக்கவும்.",
  "Saved, but the list did not reload. Tap refresh.":
    "சேமிக்கப்பட்டது, ஆனால் பட்டியல் புதுப்பிக்கப்படவில்லை. புதுப்பி பொத்தானைத் தொடவும்.",
  "Deleted, but the list did not reload. Tap refresh.":
    "நீக்கப்பட்டது, ஆனால் பட்டியல் புதுப்பிக்கப்படவில்லை. புதுப்பி பொத்தானைத் தொடவும்.",
  "No reply from the server. Check the internet and tap Save again here. It will not be saved twice.":
    "சர்வரிலிருந்து பதில் இல்லை. இணையத்தைச் சரிபார்த்து, இங்கேயே மீண்டும் சேமி பொத்தானைத் தொடவும். இரண்டு முறை சேமிக்கப்படாது.",
  "This sale was already saved with the earlier details. Close this form, refresh, and edit it in Sales.":
    "இந்த விற்பனை முந்தைய விவரத்துடன் ஏற்கனவே சேமிக்கப்பட்டது. இதை மூடி, புதுப்பித்து, விற்பனை பக்கத்தில் திருத்தவும்.",
  "This payment was already saved with the earlier details. Close this form, refresh, and check the customer history.":
    "இந்த வரவு முந்தைய விவரத்துடன் ஏற்கனவே சேமிக்கப்பட்டது. இதை மூடி, புதுப்பித்து, வாடிக்கையாளர் கணக்கைப் பார்க்கவும்.",
  "This customer has sales, so they cannot be deleted. Cancel the sales first if they were a mistake.":
    "இவருக்கு விற்பனை உள்ளதால் நீக்க முடியாது. தவறு என்றால் முதலில் விற்பனையை ரத்து செய்யவும்.",
  "This customer has payments, so they cannot be deleted. Delete the payments first if they were a mistake.":
    "இவருக்கு வரவு உள்ளதால் நீக்க முடியாது. தவறு என்றால் முதலில் வரவை நீக்கவும்.",
  "This customer has an old balance, so they cannot be deleted. Set the old balance to 0 first if it was a mistake.":
    "இவருக்கு பழைய பாக்கி உள்ளதால் நீக்க முடியாது. தவறு என்றால் முதலில் பழைய பாக்கியை 0 ஆக்கவும்.",
  "Sale updated ✓":
    "விற்பனை திருத்தப்பட்டது ✓",
  "Sale cancelled ✓":
    "விற்பனை ரத்து செய்யப்பட்டது ✓",
  "Payment saved ✓":
    "வரவு சேமிக்கப்பட்டது ✓",
  "Payment saved ✓ {amount} kept as advance.":
    "வரவு சேமிக்கப்பட்டது ✓ {amount} முன்பணமாக வைக்கப்பட்டது.",
  "Customer deleted ✓":
    "வாடிக்கையாளர் நீக்கப்பட்டார் ✓",
  "Payment deleted ✓":
    "வரவு நீக்கப்பட்டது ✓",
  "Stock entry deleted ✓":
    "இருப்பு பதிவு நீக்கப்பட்டது ✓",
  "Old balance saved ✓":
    "பழைய பாக்கி சேமிக்கப்பட்டது ✓",
  "Stock update saved. Current stock is refreshed below.":
    "இருப்பு சேமிக்கப்பட்டது.",
  "Shop settings saved ✓":
    "கடை அமைப்பு சேமிக்கப்பட்டது ✓",
  "Delete {name}?":
    "{name} நீக்கவா?",
  "Their cancelled sales are deleted too. This cannot be undone.":
    "ரத்து செய்த விற்பனைகளும் நீக்கப்படும். இதைத் திரும்பப் பெற முடியாது.",
  "Delete this {amount} payment?":
    "{amount} வரவை நீக்கவா?",
  "Received on {date}. The customer's due will go up by this amount.":
    "{date} அன்று வாங்கியது. வாடிக்கையாளரின் பாக்கி இந்த அளவு கூடும்.",
  "Delete this stock entry?":
    "இந்த இருப்பு பதிவை நீக்கவா?",
  "{quantity} ({size}) added on {date}. Stock in hand will go down by this much.":
    "{date} அன்று சேர்த்தது: {quantity} ({size}). கையில் உள்ள இருப்பு இந்த அளவு குறையும்.",
  "Welcome back":
    "வணக்கம்",
  "Sign in to see your sales and dues.":
    "விற்பனை, பாக்கி பார்க்க உள்நுழையவும்.",
  "Email address":
    "மின்னஞ்சல்",
  "Email":
    "மின்னஞ்சல்",
  "Password":
    "கடவுச்சொல்",
  "Sign in":
    "உள்நுழை",
  "Your data is private and safe":
    "உங்கள் தகவல் பாதுகாப்பாக உள்ளது",
  "Close navigation":
    "மெனுவை மூடு",
  "Open navigation":
    "மெனுவைத் திற",
  "Workspace":
    "பக்கங்கள்",
  "Tip":
    "குறிப்பு",
  "Save every sale and payment the same day.":
    "ஒவ்வொரு விற்பனையையும் வரவையும் அதே நாளில் பதிவு செய்யுங்கள்.",
  "Sign out":
    "வெளியேறு",
  "Shop settings":
    "கடை அமைப்பு",
  "Sales, dues & stock":
    "விற்பனை, பாக்கி & இருப்பு",
  "Refresh all data":
    "அனைத்தையும் புதுப்பி",
  "Refresh":
    "புதுப்பி",
  "Retry":
    "மீண்டும் முயற்சி",
  "Try again":
    "மீண்டும் முயற்சி",
  "Today's sales":
    "இன்றைய விற்பனை",
  "Sales on this day":
    "அன்றைய விற்பனை",
  "Choose date":
    "தேதி தேர்வு",
  "Money received":
    "வாங்கிய பணம்",
  "sales":
    "விற்பனை",
  "Back to today":
    "இன்றைக்குத் திரும்பு",
  "Due to collect":
    "வர வேண்டிய பாக்கி",
  "Advance with us":
    "நம்மிடம் முன்பணம்",
  "Extra paid by customers":
    "கூடுதலாகக் கொடுத்தது",
  "{count} customers":
    "{count} பேர்",
  "{count} customer":
    "{count} பேர்",
  "{count} entries":
    "{count} பதிவுகள்",
  "{count} sales · {payments} payments":
    "{count} விற்பனை · {payments} வரவு",
  "Search name or phone":
    "பெயர் அல்லது எண் தேடு",
  "Clear search":
    "தேடலை அழி",
  "Add customer":
    "வாடிக்கையாளர் சேர்",
  "Add":
    "சேர்",
  "All":
    "அனைத்தும்",
  "Has due":
    "பாக்கி உள்ளது",
  "Advance":
    "முன்பணம்",
  "Fully paid":
    "முழுதும் செலுத்தியது",
  "No sales yet":
    "இன்னும் விற்பனை இல்லை",
  "Loading…":
    "ஏற்றுகிறது…",
  "Loading customers…":
    "ஏற்றுகிறது…",
  "No customers found":
    "யாரும் கிடைக்கவில்லை",
  "No customers yet":
    "இன்னும் வாடிக்கையாளர் இல்லை",
  "Try another name or clear the filter.":
    "வேறு பெயரைத் தேடவும் அல்லது வடிகட்டியை நீக்கவும்.",
  "Add your first customer to start.":
    "முதல் வாடிக்கையாளரைச் சேர்க்கவும்.",
  "Clear filter":
    "வடிகட்டியை நீக்கு",
  "Clear filters":
    "வடிகட்டிகளை நீக்கு",
  "Customer Name":
    "வாடிக்கையாளர் பெயர்",
  "Contact & Area":
    "தொலைபேசி & ஊர்",
  "Total bills":
    "மொத்த பில்",
  "Paid":
    "செலுத்தியது",
  "Due / பாக்கி":
    "பாக்கி",
  "Status":
    "நிலை",
  "Actions":
    "செயல்கள்",
  "Joined":
    "சேர்ந்தது",
  "No phone":
    "எண் இல்லை",
  "Area not provided":
    "ஊர் இல்லை",
  "Due":
    "பாக்கி",
  "No Sales":
    "விற்பனை இல்லை",
  "New":
    "புதியவர்",
  "{shown} of {total} customers":
    "{total} பேரில் {shown} பேர்",
  "{count} customers (old data, refresh to update)":
    "{count} பேர் (பழைய தகவல், புதுப்பிக்கவும்)",
  "New sale":
    "புதிய விற்பனை",
  "Showing all sales.":
    "அனைத்து விற்பனையும்.",
  "Showing sales and totals of the last {days} days.":
    "கடந்த {days} நாட்களின் விற்பனை.",
  "Last {days} days only":
    "கடந்த {days} நாட்கள் மட்டும்",
  "Show all sales":
    "அனைத்தையும் காட்டு",
  "Send bill":
    "பில் அனுப்பு",
  "View bill":
    "பில் பார்",
  "Dismiss notification":
    "மூடு",
  "Record a new sale":
    "புதிய விற்பனை பதிவு",
  "Customer name":
    "வாடிக்கையாளர் பெயர்",
  "e.g. Lakshmi Stores":
    "எ.கா. லட்சுமி ஸ்டோர்ஸ்",
  "Phone number":
    "தொலைபேசி எண்",
  "Enter a 10-digit phone number.":
    "10 இலக்க எண்ணை உள்ளிடவும்.",
  "Address":
    "முகவரி",
  "Area, town, or village":
    "பகுதி அல்லது ஊர்",
  "Area, town, or village (optional)":
    "பகுதி அல்லது ஊர் (விருப்பம்)",
  "9876543210 (optional)":
    "9876543210 (விருப்பம்)",
  "Save changes":
    "மாற்றத்தைச் சேமி",
  "Cancel this sale?":
    "இந்த விற்பனையை ரத்து செய்யவா?",
  "The sale will be marked cancelled and removed from customer balances and stock calculations. This cannot be undone from the app.":
    "இந்த விற்பனை வாடிக்கையாளர் கணக்கிலிருந்தும் இருப்பு கணக்கிலிருந்தும் நீக்கப்படும். இதைத் திரும்பப் பெற முடியாது.",
  "Customer":
    "வாடிக்கையாளர்",
  "Date":
    "தேதி",
  "Items":
    "பொருள்",
  "Total":
    "மொத்தம்",
  "was received on this sale. Where is it now?":
    "இந்த விற்பனையில் வாங்கியது. அந்தப் பணம் இப்போது எங்கே?",
  "Returned to the customer":
    "வாடிக்கையாளரிடம் திருப்பிக் கொடுத்தாச்சு",
  "Still with us (use it for their due or as advance)":
    "நம்மிடமே உள்ளது (பாக்கிக்கு அல்லது முன்பணமாக)",
  "Choose whether the money received was returned or kept. Refresh the app if you do not see this choice.":
    "பணம் திருப்பிக் கொடுத்ததா, நம்மிடம் உள்ளதா என்று தேர்ந்தெடுக்கவும்.",
  "Cancellation reason (optional)":
    "ரத்து காரணம் (விருப்பம்)",
  "e.g. Wrong packet size or customer returned the sale":
    "எ.கா. தவறான பாக்கெட் அல்லது திருப்பிக் கொடுத்தார்",
  "Keep sale":
    "ரத்து வேண்டாம்",
  "Cancelling…":
    "ரத்து செய்கிறது…",
  "Cancel sale":
    "ரத்து செய்",
  "500g packets":
    "500 கிராம் பாக்கெட்",
  "1kg packets":
    "1 கிலோ பாக்கெட்",
  "Bulk sugar":
    "லூஸ் சர்க்கரை",
  "Bulk":
    "லூஸ்",
  "packets":
    "பாக்கெட்",
  "kg":
    "கிலோ",
  "Loading history…":
    "ஏற்றுகிறது…",
  "Nothing here yet":
    "இன்னும் எதுவும் இல்லை",
  "Nothing matches":
    "எதுவும் பொருந்தவில்லை",
  "Details":
    "விவரம்",
  "Bill":
    "பில்",
  "Balance":
    "மீதம்",
  "Loading stock details…":
    "ஏற்றுகிறது…",
  "Packet Stock":
    "பாக்கெட் இருப்பு",
  "Stock empty":
    "இருப்பு இல்லை",
  "In stock":
    "இருப்பு உள்ளது",
  "What came in, what was sold, what is left.":
    "வந்தது, விற்றது, மீதம்.",
  "Add Stock":
    "இருப்பு சேர்",
  "Add stock":
    "இருப்பு சேர்",
  "Packets In Hand":
    "கையில் உள்ள பாக்கெட்",
  "Total Stocked":
    "மொத்தம் வந்தது",
  "Total stocked":
    "மொத்தம் வந்தது",
  "All stock added so far":
    "இதுவரை சேர்த்தது",
  "Total Sold":
    "மொத்தம் விற்றது",
  "All sold so far":
    "இதுவரை விற்றது",
  "Last Stock Update":
    "கடைசியாகச் சேர்த்தது",
  "No stock update yet":
    "இன்னும் சேர்க்கவில்லை",
  "No stock added yet":
    "இன்னும் சேர்க்கவில்லை",
  "No stock added yet.":
    "இன்னும் சேர்க்கவில்லை.",
  "Empty":
    "இல்லை",
  "Available":
    "உள்ளது",
  "left":
    "மீதம்",
  "Sold":
    "விற்றது",
  "% of stock":
    "% இருப்பில்",
  "{quantity} {unit} added":
    "{quantity} {unit} சேர்த்தது",
  "Last updated {date}":
    "கடைசியாக {date}",
  "Last added {quantity} {unit} · {sold} sold after that":
    "கடைசியாகச் சேர்த்தது {quantity} {unit} · அதன்பின் விற்றது {sold}",
  "Stock Update History":
    "இருப்பு சேர்த்த பட்டியல்",
  "Each time stock was added.":
    "ஒவ்வொரு முறை சேர்த்ததும்.",
  "updates":
    "பதிவுகள்",
  "No stock updates yet":
    "இன்னும் பதிவு இல்லை",
  "Add your first stock entry to start tracking packets in hand.":
    "முதல் இருப்பைச் சேர்த்து தொடங்கவும்.",
  "sold since":
    "அதன்பின் விற்றது",
  "Delete stock entry":
    "இருப்பு பதிவை நீக்கு",
  "Packet size":
    "பாக்கெட் அளவு",
  "Stock added":
    "சேர்த்தது",
  "Sold since":
    "அதன்பின் விற்றது",
  "Note":
    "குறிப்பு",
  "Updated":
    "பதிவான நேரம்",
  "Stock left = stock added − sold.":
    "மீதம் = சேர்த்தது − விற்றது.",
  "Bulk sugar (kg)":
    "லூஸ் சர்க்கரை (கிலோ)",
  "Quantity (kg)":
    "அளவு (கிலோ)",
  "Number of packets":
    "பாக்கெட் எண்ணிக்கை",
  "Stock added on":
    "சேர்த்த தேதி",
  "e.g. Weekly stock from supplier":
    "எ.கா. வாராந்திர சரக்கு",
  "Save stock":
    "இருப்பைச் சேமி",
  "No phone or area saved":
    "எண், ஊர் இல்லை",
  "Edit customer":
    "விவரம் திருத்து",
  "Delete customer":
    "வாடிக்கையாளரை நீக்கு",
  "Has to pay you · பாக்கி":
    "தர வேண்டிய பாக்கி",
  "Advance with us · முன்பணம்":
    "நம்மிடம் முன்பணம்",
  "All paid":
    "பாக்கி இல்லை",
  "Used automatically on the next sale":
    "அடுத்த விற்பனையில் தானாகக் கழியும்",
  "% paid so far":
    "% செலுத்தியுள்ளார்",
  "Old balance":
    "பழைய பாக்கி",
  "Last paid":
    "கடைசி வரவு",
  "Last paid {date}":
    "கடைசி வரவு {date}",
  "Receive":
    "பணம் வாங்கு",
  "Call":
    "அழை",
  "Remind":
    "நினைவூட்டு",
  "Total paid":
    "மொத்த வரவு",
  "Needs a phone number and some due amount":
    "தொலைபேசி எண்ணும் பாக்கியும் தேவை",
  "History":
    "கணக்கு",
  "Sales and payments will show here.":
    "விற்பனையும் வரவும் இங்கே வரும்.",
  "Type & Description":
    "விவரம்",
  "Balance after":
    "மீதி பாக்கி",
  "Sale":
    "விற்பனை",
  "Opening":
    "பழையது",
  "Payment":
    "வரவு",
  "Delete payment":
    "வரவை நீக்கு",
  "Delete":
    "நீக்கு",
  "Totals":
    "மொத்தம்",
  "Balance now":
    "இப்போதைய நிலை",
  "Cash":
    "ரொக்கம்",
  "· paid":
    "· செலுத்தியது",
  "{amount} due":
    "{amount} பாக்கி",
  "{amount} advance":
    "{amount} முன்பணம்",
  "Paid · {method}":
    "வரவு · {method}",
  "{count} kg sugar":
    "{count} கிலோ சர்க்கரை",
  "{count} × {size} packet":
    "{count} × {size} பாக்கெட்",
  "{count} kg bulk":
    "{count} கிலோ லூஸ்",
  "Sale · {items}":
    "விற்பனை · {items}",
  "More actions":
    "மேலும்",
  "Receive / Advance":
    "பணம் / முன்பணம்",
  "Ledger":
    "கணக்கு",
  "All good":
    "சரியாக உள்ளது",
  "{count} running low":
    "{count} குறைவு",
  "Checking stock…":
    "பார்க்கிறது…",
  "Stock tracking is not set up":
    "இருப்பு இன்னும் பதிவு செய்யவில்லை",
  "Add your first stock entry to see alerts here.":
    "முதல் இருப்பைச் சேர்த்தால் எச்சரிக்கை இங்கே வரும்.",
  "Stock is fine":
    "இருப்பு போதும்",
  "Nothing is running low.":
    "எதுவும் குறைவாக இல்லை.",
  "Only {quantity} {unit} left":
    "மீதம் {quantity} {unit} மட்டும்",
  "Out of stock":
    "இருப்பு இல்லை",
  "Low stock":
    "குறைவு",
  "Open stock":
    "இருப்பைப் பார்",
  "Recent activity":
    "சமீபத்திய பதிவுகள்",
  "See all":
    "அனைத்தும்",
  "No transactions yet":
    "இன்னும் பதிவு இல்லை",
  "New sales and payments show here.":
    "புதிய விற்பனையும் வரவும் இங்கே வரும்.",
  "· Cancelled":
    "· ரத்து",
  "Cancelled":
    "ரத்து",
  "Payment received":
    "வரவு",
  "Bank transfer":
    "வங்கி",
  "Bank":
    "வங்கி",
  "Other":
    "மற்றவை",
  "Part paid":
    "பகுதி செலுத்தியது",
  "Not paid":
    "செலுத்தவில்லை",
  "Paid at sale":
    "விற்பனையில் வாங்கியது",
  "Still due":
    "மீதி பாக்கி",
  "Discount given":
    "தள்ளுபடி",
  "Search customer or note":
    "பெயர் அல்லது குறிப்பு தேடு",
  "Search sales":
    "விற்பனை தேடு",
  "Active":
    "நடப்பு",
  "of":
    "/",
  "Loading sales…":
    "ஏற்றுகிறது…",
  "No sales found":
    "எதுவும் கிடைக்கவில்லை",
  "Tap + to record your first sale.":
    "முதல் விற்பனைக்கு + தொடவும்.",
  "Try another name or filter.":
    "வேறு பெயர் அல்லது வடிகட்டி முயற்சிக்கவும்.",
  "Sale details":
    "விவரம்",
  "Due now":
    "இப்போது பாக்கி",
  "/ kg":
    "/ கிலோ",
  "each":
    "ஒன்று",
  "{amount} off":
    "{amount} தள்ளுபடி",
  "Discount":
    "தள்ளுபடி",
  "Cancelled:":
    "ரத்து:",
  "Paid now":
    "வாங்கியது",
  "Advance used":
    "முன்பணம் கழித்தது",
  "Advance used {amount}":
    "முன்பணம் கழித்தது {amount}",
  "Extra to advance {amount}":
    "கூடுதல் முன்பணம் {amount}",
  "Extra → advance":
    "கூடுதல் → முன்பணம்",
  "still to pay":
    "தர வேண்டும்",
  "paid later":
    "பின்னர் செலுத்தியது",
  "saved for next sale":
    "அடுத்த விற்பனைக்கு",
  "covered by advance":
    "முன்பணத்தில் கழிந்தது",
  "fully paid":
    "முழுதும் செலுத்தியது",
  "Print receipt":
    "பில் அச்சிடு",
  "Edit sale":
    "விற்பனை திருத்து",
  "sale":
    "விற்பனை",
  "{count} sales · newest first":
    "{count} விற்பனை · புதியது முதலில்",
  "{count} sale · newest first":
    "{count} விற்பனை",
  "Cancelled sales are not counted":
    "ரத்து செய்தவை கணக்கில் இல்லை",
  "Cane sugar ledger":
    "கரும்பு சர்க்கரை",
  "Receipt #":
    "பில் #",
  "Phone":
    "தொலைபேசி",
  "Rate":
    "விலை",
  "Amount":
    "தொகை",
  "Bill total":
    "பில் மொத்தம்",
  "Extra (kept as advance)":
    "கூடுதல் (முன்பணம்)",
  "Unpaid on this bill":
    "இந்த பில்லில் பாக்கி",
  "Paid by":
    "செலுத்திய முறை",
  "CANCELLED":
    "ரத்து",
  "Note:":
    "குறிப்பு:",
  "Thank you!":
    "நன்றி!",
  "Total due now (பாக்கி)":
    "மொத்த பாக்கி",
  "Advance with us (முன்பணம்)":
    "நம்மிடம் முன்பணம்",
  "Send bill on WhatsApp":
    "WhatsApp-இல் பில் அனுப்பு",
  "Add a phone number to this customer to send the bill on WhatsApp.":
    "WhatsApp-இல் பில் அனுப்ப இவரின் தொலைபேசி எண்ணைச் சேர்க்கவும்.",
  "Print":
    "அச்சிடு",
  "Edit":
    "திருத்து",
  "Allow pop-ups to print the receipt.":
    "அச்சிட pop-up அனுமதிக்கவும்.",
  "Close dialog":
    "மூடு",
  "New customer":
    "புதிய வாடிக்கையாளர்",
  "Customer details":
    "வாடிக்கையாளர் விவரம்",
  "Receive money":
    "பணம் வாங்கு",
  "Account history":
    "கணக்கு விவரம்",
  "WhatsApp reminder":
    "WhatsApp நினைவூட்டல்",
  "Day closing":
    "நாள் கணக்கு",
  "Cancel":
    "வேண்டாம்",
  "Saving…":
    "சேமிக்கிறது…",
  "No due":
    "பாக்கி இல்லை",
  "＋ New customer":
    "＋ புதிய வாடிக்கையாளர்",
  "Select a customer":
    "வாடிக்கையாளர் தேர்வு",
  "Search name, phone or area…":
    "பெயர், எண், ஊர் தேடு…",
  "Create new customer":
    "புதிய வாடிக்கையாளர் சேர்",
  "No customers match “{query}”.":
    "“{query}” யாரும் இல்லை.",
  "500 g":
    "500 கிராம்",
  "1 kg":
    "1 கிலோ",
  "Loose":
    "லூஸ்",
  "packet":
    "பாக்கெட்",
  "per kg":
    "கிலோ கணக்கு",
  "Name":
    "பெயர்",
  "10 digits":
    "10 இலக்கம்",
  "What was sold?":
    "என்ன விற்றது?",
  "How many kg?":
    "எத்தனை கிலோ?",
  "How many packets?":
    "எத்தனை பாக்கெட்?",
  "Less":
    "குறை",
  "More":
    "கூட்டு",
  "Rate per kg (₹)":
    "கிலோ விலை (₹)",
  "Rate per packet (₹)":
    "பாக்கெட் விலை (₹)",
  "Bill amount":
    "பில் தொகை",
  "discount":
    "தள்ளுபடி",
  "To collect now":
    "இப்போது வாங்க வேண்டியது",
  "advance available":
    "முன்பணம் உள்ளது",
  "Money received now (₹)":
    "இப்போது வாங்கியது (₹)",
  "Full":
    "முழுதும்",
  "None":
    "இல்லை",
  "Fully paid ✓":
    "முழுதும் செலுத்தியாச்சு ✓",
  "{amount} will be added to due":
    "{amount} பாக்கியில் சேரும்",
  "{amount} extra will be kept as advance":
    "கூடுதல் {amount} முன்பணமாக இருக்கும்",
  "More options (date, discount, note)":
    "மேலும் (தேதி, தள்ளுபடி, குறிப்பு)",
  "Sale date":
    "விற்பனை தேதி",
  "Discount (₹)":
    "தள்ளுபடி (₹)",
  "Optional":
    "விருப்பம்",
  "Discount cannot be more than the bill amount.":
    "தள்ளுபடி பில் தொகையை விட அதிகமாக இருக்கக் கூடாது.",
  "Discount must be between zero and the bill total.":
    "தள்ளுபடி பில் தொகையை விட அதிகமாக இருக்கக் கூடாது.",
  "Save sale":
    "சேமி",
  "Total due to collect":
    "வர வேண்டிய மொத்த பாக்கி",
  "Received today":
    "இன்று வந்தது",
  "This month":
    "இந்த மாதம்",
  "Customer dues":
    "வாடிக்கையாளர் பாக்கி",
  "Export":
    "பதிவிறக்கு",
  "Filters":
    "வடிகட்டி",
  "More filters":
    "மேலும் வடிகட்டி",
  "Sort by":
    "வரிசை",
  "Highest due first":
    "அதிக பாக்கி முதலில்",
  "Recently paid":
    "சமீபத்தில் செலுத்தியவர்",
  "Name (A–Z)":
    "பெயர் வரிசை",
  "Last paid from":
    "கடைசி வரவு முதல்",
  "Last paid to":
    "கடைசி வரவு வரை",
  "Reset filters":
    "வடிகட்டியை நீக்கு",
  "Loading dues…":
    "ஏற்றுகிறது…",
  "No one owes you money 🎉":
    "யாரும் பாக்கி இல்லை 🎉",
  "All dues are collected.":
    "அனைத்து பாக்கியும் வந்துவிட்டது.",
  "Set or correct old balance":
    "பழைய பாக்கியை மாற்று",
  "No payment yet":
    "இன்னும் வரவு இல்லை",
  "Bills":
    "பில்",
  "Bills ({count})":
    "பில் ({count})",
  "Old":
    "பழையது",
  "Rows per page":
    "ஒரு பக்கத்தில்",
  "Previous page":
    "முந்தைய பக்கம்",
  "Next page":
    "அடுத்த பக்கம்",
  "Money the customer owed before you started this app (from your old notebook). Saving again replaces the old amount.":
    "இந்த ஆப் தொடங்கும் முன் இருந்த பாக்கி (பழைய நோட்டிலிருந்து). மீண்டும் சேமித்தால் பழைய தொகை மாறும்.",
  "Old balance now":
    "இப்போதைய பழைய பாக்கி",
  "Total due now":
    "மொத்த பாக்கி",
  "Old balance (₹)":
    "பழைய பாக்கி (₹)",
  "As on date":
    "தேதி",
  "e.g. From old notebook":
    "எ.கா. பழைய நோட்டிலிருந்து",
  "Save":
    "சேமி",
  "No phone number saved":
    "தொலைபேசி எண் இல்லை",
  "This customer has no outstanding due. Payment reminders are only available when an amount is pending.":
    "இவருக்கு பாக்கி இல்லை. பாக்கி இருந்தால் மட்டுமே நினைவூட்ட முடியும்.",
  "Add a valid phone number to this customer before creating a WhatsApp reminder.":
    "நினைவூட்ட முதலில் இவரின் தொலைபேசி எண்ணைச் சேர்க்கவும்.",
  "Language":
    "மொழி",
  "Message (you can edit)":
    "செய்தி (மாற்றலாம்)",
  "Opens WhatsApp. Check the message, then press send.":
    "WhatsApp திறக்கும். செய்தியைப் பார்த்து அனுப்பவும்.",
  "Close":
    "மூடு",
  "Open WhatsApp":
    "WhatsApp திற",
  "Add a customer first.":
    "முதலில் வாடிக்கையாளரைச் சேர்க்கவும்.",
  "From customer":
    "யாரிடமிருந்து",
  "Advance now":
    "இப்போது முன்பணம்",
  "Amount received (₹)":
    "வாங்கிய தொகை (₹)",
  "Full due":
    "முழு பாக்கி",
  "Due fully cleared ✓":
    "பாக்கி முழுதும் தீர்ந்தது ✓",
  "Due cleared ✓":
    "பாக்கி தீர்ந்தது ✓",
  "{amount} will still be due":
    "இன்னும் {amount} பாக்கி இருக்கும்",
  "{amount} kept as advance":
    "{amount} முன்பணமாக இருக்கும்",
  "total {amount}":
    "மொத்தம் {amount}",
  "{amount} goes to the due.":
    "{amount} பாக்கியில் கழியும்.",
  "More options (date, UPI ref, note)":
    "மேலும் (தேதி, UPI எண், குறிப்பு)",
  "Date & time":
    "தேதி & நேரம்",
  "UPI / bank reference":
    "UPI / வங்கி எண்",
  "Save payment":
    "வரவைச் சேமி",
  "Sale (advance used)":
    "விற்பனை (முன்பணம் கழித்தது)",
  "Sale (extra paid)":
    "விற்பனை (கூடுதல்)",
  "Sale (fully paid)":
    "விற்பனை (முழுதும் செலுத்தியது)",
  "Sale (part paid)":
    "விற்பனை (பகுதி)",
  "Sale (not paid)":
    "விற்பனை (செலுத்தவில்லை)",
  "Download as Excel (CSV)":
    "Excel-ஆக பதிவிறக்கு",
  "Payments":
    "வரவு",
  "Search note or UPI ref":
    "குறிப்பு அல்லது UPI எண் தேடு",
  "Search":
    "தேடு",
  "From":
    "முதல்",
  "To":
    "வரை",
  "Any method":
    "எல்லா முறையும்",
  "Ref:":
    "எண்:",
  "To show a payment QR, add your UPI ID in Menu → Shop settings.":
    "QR காட்ட, மெனு → கடை அமைப்பு பக்கத்தில் UPI ID சேர்க்கவும்.",
  "Enter the money received to show the payment QR.":
    "QR காட்ட, வாங்கிய தொகையை உள்ளிடுங்கள்.",
  "Show payment QR":
    "QR காட்டு",
  "Payment QR":
    "பணம் செலுத்தும் QR",
  "Check that the money reached your bank before saving.":
    "சேமிக்கும் முன் பணம் வங்கியில் வந்ததா என்று பார்க்கவும்.",
  "Payment QR codes send money to this UPI ID. Check it carefully.":
    "QR மூலம் வரும் பணம் இந்த UPI ID-க்குப் போகும். கவனமாகச் சரிபார்க்கவும்.",
  "Name on the bank account":
    "வங்கிக் கணக்கில் உள்ள பெயர்",
  "Enter a valid UPI ID, like name@bank.":
    "சரியான UPI ID உள்ளிடவும் (name@bank போல).",
  "Enter the name on the bank account.":
    "வங்கிக் கணக்கில் உள்ள பெயரை உள்ளிடவும்.",
  "Returned to customers":
    "திருப்பிக் கொடுத்தது",
  "Cash at day start (₹)":
    "காலையில் இருந்த பணம் (₹)",
  "Cash counted now (₹)":
    "இப்போது எண்ணிய பணம் (₹)",
  "Cash you should have":
    "கையில் இருக்க வேண்டியது",
  "Matches ✓":
    "சரியாக உள்ளது ✓",
  "{amount} short":
    "{amount} குறைவு",
  "{amount} extra":
    "{amount} அதிகம்",
  "Expenses":
    "செலவு",
  "Expenses & Profit":
    "செலவு & லாபம்",
  "Add expense":
    "செலவு சேர்",
  "Save expense":
    "செலவைச் சேமி",
  "Delete expense":
    "செலவை நீக்கு",
  "Expense saved ✓":
    "செலவு சேமிக்கப்பட்டது ✓",
  "Expense deleted ✓":
    "செலவு நீக்கப்பட்டது ✓",
  "Delete this {amount} expense?":
    "{amount} செலவை நீக்கவா?",
  "Buying price saved ✓":
    "வாங்கிய விலை சேமிக்கப்பட்டது ✓",
  "No expenses this month":
    "இந்த மாதம் செலவு இல்லை",
  "Amount spent (₹)":
    "செலவு தொகை (₹)",
  "Spent on":
    "எதற்கு?",
  "Paid with":
    "செலுத்திய முறை",
  "Sugar purchase":
    "சர்க்கரை கொள்முதல்",
  "Transport":
    "வண்டி செலவு",
  "Packing":
    "பேக்கிங்",
  "Salary":
    "சம்பளம்",
  "Rent & bills":
    "வாடகை & பில்",
  "Tea & food":
    "டீ & சாப்பாடு",
  "This lowers the cash, not the profit. Profit uses the buying price you enter in Stock.":
    "இது கையில் உள்ள பணத்தைக் குறைக்கும், லாபத்தை அல்ல. இருப்பில் கொடுக்கும் வாங்கிய விலையை வைத்தே லாபம் கணக்கிடப்படும்.",
  "Previous month":
    "முந்தைய மாதம்",
  "Next month":
    "அடுத்த மாதம்",
  "Buying price of sugar sold":
    "விற்ற சர்க்கரையின் வாங்கிய விலை",
  "Profit":
    "லாபம்",
  "Loss":
    "நஷ்டம்",
  "Sales include money customers still owe.":
    "வாடிக்கையாளர்கள் இன்னும் தர வேண்டிய பணமும் விற்பனையில் சேரும்.",
  "{amount} paid for sugar purchases is not taken off again; the buying price covers it.":
    "சர்க்கரை கொள்முதலுக்குக் கொடுத்த {amount} மீண்டும் கழிக்கப்படாது; வாங்கிய விலையில் அது சேர்ந்துள்ளது.",
  "To see the profit, enter what you pay for the sugar.":
    "லாபத்தைப் பார்க்க, சர்க்கரை வாங்கிய விலையை உள்ளிடுங்கள்.",
  "Buying price of 1 kg loose sugar (₹)":
    "1 கிலோ லூஸ் வாங்கிய விலை (₹)",
  "Buying price of one {size} packet (₹)":
    "ஒரு {size} பாக்கெட் வாங்கிய விலை (₹)",
  "Buying price per kg (₹)":
    "கிலோ வாங்கிய விலை (₹)",
  "Buying price per packet (₹)":
    "பாக்கெட் வாங்கிய விலை (₹)",
  "Optional, needed for profit":
    "விருப்பம்; லாபம் பார்க்கத் தேவை",
  "What do you want to cancel?":
    "எதை ரத்து செய்ய வேண்டும்?",
  "The whole bill":
    "முழு பில்",
  "Only {item}":
    "{item} மட்டும்",
  "Edit {item}":
    "{item} திருத்து",
  "Add another item":
    "இன்னொரு பொருள் சேர்",
  "Next item":
    "அடுத்த பொருள்",
  "Remove item":
    "பொருளை நீக்கு",
  "Money spent is taken off only if you added it in Expenses. These two amounts are not saved.":
    "செலவில் பதிவு செய்த பணம் மட்டுமே கழிக்கப்படும். இந்த இரண்டு தொகையும் சேமிக்கப்படாது.",
  "Enter the amount spent.":
    "செலவு தொகையை உள்ளிடுங்கள்.",
  "Buying price must be at least 0.01.":
    "வாங்கிய விலை குறைந்தது 0.01 இருக்க வேண்டும்.",
  "Unable to load expenses.":
    "செலவுகளை ஏற்ற முடியவில்லை.",
  "Unable to save the expense.":
    "செலவைச் சேமிக்க முடியவில்லை.",
  "Unable to delete the expense.":
    "செலவை நீக்க முடியவில்லை.",
  "Unable to save the price.":
    "விலையைச் சேமிக்க முடியவில்லை.",
  "Some expenses did not load. Tap refresh to try again.":
    "சில செலவுகள் வரவில்லை. மீண்டும் முயல புதுப்பி அழுத்துங்கள்.",
  "This expense was already saved with the earlier details. Close this form and check the list.":
    "இந்தச் செலவு முந்தைய விவரங்களுடன் ஏற்கனவே சேமிக்கப்பட்டது. படிவத்தை மூடி பட்டியலைப் பாருங்கள்.",
  "No stock was added for this size yet. Add it in Stock with its buying price.":
    "இந்த அளவுக்கு இன்னும் இருப்பு சேர்க்கவில்லை. வாங்கிய விலையுடன் இருப்பில் சேருங்கள்.",
};
