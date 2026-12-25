import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, LegalSection } from "@/components/legal-page";

export const metadata: Metadata = {
  title: "Privacy Notice | HolyHub",
  description: "HolyHub Privacy Notice. Last updated: 24 November 2026.",
};

export default function PrivacyPage() {
  return (
    <LegalPage
      title="HolyHub Privacy Notice"
      lastUpdated="24 November 2026"
      intro="At HolyHub, we value your privacy. This notice explains how we collect, use, share and protect your personal information, and the rights you have."
    >
      <LegalSection title="1. Who we are">
        <p>HolyHub is a Christian marketplace operated by Alea Daniel, a sole trader trading as HolyHub.</p>

        <p><strong>Data controller:</strong> Alea Daniel, trading as HolyHub</p>

        <p><strong>Email:</strong> <a className="text-link" href="mailto:official.holyhub@gmail.com">official.holyhub@gmail.com</a></p>

        <p><strong>Business correspondence address:</strong> <a className="text-link" href="https://www.google.com/maps/search/8+South+Hanningfield+Way,+SS11+7DR,+United+Kingdom?entry=gmail&amp;source=g">8 South Hanningfield Way, SS11 7DR, United Kingdom</a></p>
      </LegalSection>

      <LegalSection title="2. Information we collect">
        <p>Depending on how you interact with HolyHub, we may collect:</p>

        <ul>
          <li>Your name, email address and account information.</li>
          <li>Order, payment reference and delivery information.</li>
          <li>Business details, seller applications and product listings.</li>
          <li>Messages, enquiries and customer support information.</li>
          <li>Marketing preferences and consent records.</li>
          <li>Technical and security information needed to operate the website.</li>
          <li>Publicly available business contact information used for relevant outreach.</li>
        </ul>

        <p>Our payment provider handles card payments. HolyHub does not store your complete card details.</p>
      </LegalSection>

      <LegalSection title="3. How we use your information">
        <p>We use personal information to:</p>

        <ul>
          <li>Create and manage accounts.</li>
          <li>Process orders and support deliveries.</li>
          <li>Review and manage seller applications.</li>
          <li>Answer enquiries and provide support.</li>
          <li>Protect our marketplace against fraud and misuse.</li>
          <li>Maintain and improve our services.</li>
          <li>Meet legal, tax and accounting obligations.</li>
          <li>Send relevant updates or business communications where legally permitted.</li>
        </ul>

        <p>Depending on the activity, we rely on your consent, performance of a contract, legal obligations or our legitimate interests.</p>

        <p>We do not rely on legitimate interests to bypass marketing consent requirements.</p>
      </LegalSection>

      <LegalSection title="4. Who we share information with">
        <p>We use service providers to help operate HolyHub, including:</p>

        <ul>
          <li><strong>Supabase:</strong> Website database and authentication.</li>
          <li><strong>Stripe:</strong> Payment processing.</li>
          <li><strong>Gmail:</strong> Email communications.</li>
          <li><strong>HubSpot:</strong> Customer relationship management and outreach while it remains in use.</li>
        </ul>

        <p>We may also share relevant information with independent sellers to fulfil orders, and with professional advisers or authorities where necessary or legally required.</p>

        <p>Some providers may process information outside the UK. Where required, international transfers are protected using recognised legal safeguards. You can contact us for further information about these arrangements.</p>

        <p>We do not sell your personal information to advertisers.</p>
      </LegalSection>

      <LegalSection title="5. Marketing and communication preferences">
        <p>We may contact relevant businesses and organisations about HolyHub where permitted by law.</p>

        <p>If you subscribe to marketing updates, you can unsubscribe at any time.</p>

        <p>If you ask us to stop contacting you for marketing purposes, we will respect your request. We may keep a minimal record of your preference to prevent further unwanted contact.</p>
      </LegalSection>

      <LegalSection title="6. How long we keep information">
        <p>We keep personal information only for as long as necessary for the purpose collected or another valid legal reason.</p>

        <p>For example:</p>

        <ul>
          <li>Account information is generally kept while your account remains active.</li>
          <li>Order and financial records may be retained for applicable tax, accounting or legal purposes.</li>
          <li>Seller applications and support enquiries are retained only as long as reasonably necessary.</li>
          <li>Marketing preferences may be retained while relevant, with minimal unsubscribe records kept where necessary.</li>
          <li>Information no longer required is deleted or anonymised where appropriate.</li>
        </ul>

        <p>Retention depends on the type of information, applicable legal obligations and whether any ongoing dispute or claim requires records to be preserved.</p>
      </LegalSection>

      <LegalSection title="7. Your privacy rights">
        <p>Depending on the circumstances, you may have the right to:</p>

        <ul>
          <li>Access your personal information.</li>
          <li>Correct inaccurate information.</li>
          <li>Request deletion or restriction of processing.</li>
          <li>Object to processing, including direct marketing.</li>
          <li>Withdraw consent where applicable.</li>
          <li>Request data portability where applicable.</li>
        </ul>

        <p>To exercise your rights or raise a privacy concern, email <a className="text-link" href="mailto:official.holyhub@gmail.com">official.holyhub@gmail.com</a>.</p>

        <p>You also have the right to complain to the Information Commissioner’s Office (ICO), the UK’s data protection regulator.</p>

        <p><strong>ICO website:</strong> <a className="text-link" href="https://ico.org.uk">https://ico.org.uk</a></p>
      </LegalSection>

      <LegalSection title="8. Cookies and website storage">
        <p>HolyHub may use cookies and similar technologies needed to operate and secure the website.</p>

        <p>Where required by law, we will ask for consent before using optional cookies or similar technologies.</p>

        <p>More information will be provided through our <Link className="text-link" href="/cookies">Cookie &amp; Device Storage Notice</Link>.</p>
      </LegalSection>

      <LegalSection title="9. Age and privacy">
        <p>HolyHub’s marketplace accounts, purchasing, selling and other interactive participation are intended for adults aged 18 and over.</p>

        <p>We aim to provide privacy-conscious public browsing for all visitors, including younger people who may access publicly available pages.</p>
      </LegalSection>

      <LegalSection title="10. Changes to this notice">
        <p>We may update this notice when our services, providers or privacy practices change.</p>

        <p>The most recent version will be available on our website.</p>

        <p>For privacy questions, contact <a className="text-link" href="mailto:official.holyhub@gmail.com">official.holyhub@gmail.com</a>.</p>
      </LegalSection>
    </LegalPage>
  );
}
