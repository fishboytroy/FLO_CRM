# Contact export

In **Contacts and opportunities**, **Export Contacts (.xls)** downloads the account's accessible contacts, regardless of the page filters. It is an Excel 97–2003 workbook. The first row is EMAIL ADDRESS, FIRST NAME, LAST NAME, ADDRESS, STATE ZIP US. ADDRESS contains street, optional unit, and city. The last column uses the saved mailing state and mailing ZIP; neither the ZIP used to allocate a lead nor an organization's purchased territories are used as address data. Empty fields stay blank; no notes, phone numbers, or assignment metadata are exported.

An active or trialing individual account owner can export that organization's contacts. In a team, owners and admins can export that organization's contacts; agents get only their own assigned contacts. Internal review accounts, unauthenticated callers, and users without a current membership are not eligible. The server derives the account from the current session and membership; no account ID is accepted from the client. Downloads are never cached. Large exports fail explicitly rather than silently truncating.

The XLS has a Mailchimp-style layout, not an automatic Mailchimp integration. Before uploading, save an import copy as CSV and map the address fields per [Mailchimp's address guide](https://mailchimp.com/help/import-mailing-addresses-postcards/). Check incomplete addresses and blank emails. Do not mark contacts as subscribed unless you have the required permission.

## Import contacts

**Contacts and opportunities → Import Contacts** allows manual entry for one contact or upload of a BIFF8 .xls / UTF-8 .csv with the same five headers. Import reads the first tab; a batch can contain up to 500 contacts and 1 MB. The name is required; email and mailing details are optional. Use plain text, not formulas, and use the single-contact form for addresses that need precise street/unit/city fields. The five-column format combines those fields and does not guarantee perfect reconstruction of all freeform addresses.

A batch with an invalid row does not write any records. Duplicates are skipped without modifying existing contacts: the normalized email identifies a match if present; otherwise an exact normalized name and mailing-address match is used. Duplicate checking stays inside the same authorized visibility scope as export. The import assigns personal records to the individual owner or team agent, as appropriate. It never sets a routing ZIP, runs territory matching, triggers intake email, or sets Mailchimp subscription status. The export still includes all contacts in the download scope regardless of screen filters.

Vercel Preview deployments validate sample rows without saving anything. Real imports should be tested only on an isolated database until production approval.
