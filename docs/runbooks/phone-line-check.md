# Checking what kind of phone number an invited friend has

An invited friend confirms a mobile number (M11 §4.4). Internet numbers cost nothing to make, so we refuse them. Twilio Lookup tells us which kind a number is, but "Canadian phone numbers require special approval"; without it Twilio answers error 60601 and we know nothing ([Line Type Intelligence](https://www.twilio.com/docs/lookup/v2-api/line-type-intelligence), read 2026-12-24).

**Until then:** nobody is refused for it. `/admin/growth` says once that the kind of number couldn't be checked, and a person looks at every invitation.

## Ask Twilio

1. Console → Lookup, with the account that sends our texts. The API key is the one in `TWILIO_API_KEY_SID`; nothing new to deploy.
2. Open a support ticket. Ask for:
   - **Lookup v2, Line Type Intelligence, for Canadian numbers (+1).**
   - Use: "We check once, when a customer asks for a code by text, whether a number is mobile, to stop fake accounts. We don't store the number, only a keyed hash, and we don't look up numbers people didn't give us."
   - Volume: under 500 a month in the pilot.
   - Questions: the price per lookup, whether the approval covers all Canadian carriers, and how long it takes.
3. Have ready: legal name and address, the website, the privacy policy. Only the owner can sign their form.

## When it is approved

1. Look up your own mobile number and an internet number with the same API key: the answers must be `mobile` and `nonFixedVoip`.
2. Watch `/admin/growth` for a week. The notice should disappear for new invitations.
3. Then two people can switch on "Refuse phone numbers we can't check" in the offer. It counts for people who join from then on.
4. If good numbers are refused, switch it off again the same way.
