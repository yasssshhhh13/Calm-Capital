/**
 * Calm Capital - Premium Welcome Email Template
 * 
 * Showcases the 4 Hero Features:
 * 1. Multi-PAN Allotment Vault
 * 2. Live GMP & IPO Forensics
 * 3. Discipline Forex Journal
 * 4. Live Forex News & Macro Calendar
 * 
 * Official Instagram Handle: @calmcapital_space (https://instagram.com/calmcapital_space)
 */

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function generateWelcomeEmail({ name = "Trader", email = "", loginTime = "" }) {
  const formattedTime = loginTime || new Date().toUTCString();
  const displayName = name && name !== "Trader" ? name.trim() : "Trader";
  const userEmail = email ? email.toLowerCase() : "";
  const htmlName = escapeHtml(displayName);
  const htmlEmail = escapeHtml(userEmail);
  const htmlTime = escapeHtml(formattedTime);

  const subject = `Welcome to Calm Capital — Your IPO & Forex Trading Desk is Ready`;

  const html = `<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html xmlns="http://www.w3.org/1999/xhtml" lang="en">
<head>
  <meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="x-apple-disable-message-reformatting" />
  <!--[if mso]>
  <style type="text/css">
    body, table, td, p, a { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif !important; }
  </style>
  <![endif]-->
  <title>Welcome to Calm Capital</title>
  <style type="text/css">
    /* Reset styles */
    body, p, h1, h2, h3, h4, h5, h6 { margin: 0; padding: 0; }
    body { -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; background-color: #03060E; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; }
    table, td { mso-table-lspace: 0pt; mso-table-rspace: 0pt; border-collapse: collapse; }
    img { -ms-interpolation-mode: bicubic; border: 0; height: auto; line-height: 100%; outline: none; text-decoration: none; }
    a { color: #1c9bda; text-decoration: none; }

    /* Mobile Responsive */
    @media only screen and (max-width: 620px) {
      .email-container { width: 100% !important; max-width: 100% !important; }
      .mobile-p-6 { padding: 24px 16px !important; }
      .mobile-p-4 { padding: 20px 16px !important; }
      .mobile-h1 { font-size: 24px !important; line-height: 32px !important; }
      .mobile-btn { width: 100% !important; text-align: center !important; }
    }
  </style>
</head>
<body style="margin: 0; padding: 0; background-color: #03060E; color: #CBD5E1;">
  
  <!-- Outer Wrapper Table -->
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #03060E; min-height: 100%;">
    <tr>
      <td align="center" style="padding: 40px 14px 60px 14px;">
        
        <!-- Main Email Container (Max Width 600px) -->
        <table role="presentation" class="email-container" width="600" cellspacing="0" cellpadding="0" border="0" style="width: 600px; max-width: 600px; background-color: #060D1A; border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 24px; overflow: hidden; box-shadow: 0 25px 60px -15px rgba(0, 0, 0, 0.8);">
          
          <!-- TOP ACCENT LINE (Dual-Market Emerald to Cyan Gradient) -->
          <tr>
            <td height="3" style="background: linear-gradient(90deg, #10B981 0%, #14B8A6 35%, #1C9BDA 70%, #0284C7 100%); line-height: 3px; font-size: 3px;">&nbsp;</td>
          </tr>

          <!-- HEADER: Brand Emblem & Live Status Pill -->
          <tr>
            <td style="padding: 36px 40px 24px 40px;" class="mobile-p-6">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td align="left" valign="middle">
                    <table role="presentation" cellspacing="0" cellpadding="0" border="0">
                      <tr>
                        <td valign="middle" style="padding-right: 14px;">
                          <img src="https://calmcapital.space/logo.png" alt="Calm Capital" width="42" height="42" style="display: block; border-radius: 12px; width: 42px; height: 42px; background-color: #0A1628; border: 1px solid rgba(255, 255, 255, 0.1);" />
                        </td>
                        <td valign="middle">
                          <span style="font-size: 20px; font-weight: 800; color: #FFFFFF; letter-spacing: -0.4px; display: block; line-height: 24px;">Calm Capital</span>
                          <span style="font-size: 10px; font-weight: 700; color: #10B981; text-transform: uppercase; letter-spacing: 1.5px; display: block; line-height: 14px; margin-top: 3px;">Designed by Discipline</span>
                        </td>
                      </tr>
                    </table>
                  </td>
                  <td align="right" valign="middle">
                    <span style="display: inline-block; background-color: rgba(16, 185, 129, 0.1); border: 1px solid rgba(16, 185, 129, 0.3); border-radius: 20px; padding: 5px 13px; font-size: 10.5px; font-weight: 700; color: #34D399; letter-spacing: 0.8px; text-transform: uppercase;">
                      &#x25CF; DESK LIVE
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- HERO BANNER: Personal Greeting & Core Value -->
          <tr>
            <td style="padding: 4px 40px 24px 40px;" class="mobile-p-6">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background: linear-gradient(145deg, #091527 0%, #0C1E37 100%); border: 1px solid rgba(28, 155, 218, 0.25); border-radius: 20px; overflow: hidden;">
                <tr>
                  <td style="padding: 32px 30px;" class="mobile-p-4">
                    <div style="display: inline-block; background-color: rgba(28, 155, 218, 0.12); border: 1px solid rgba(28, 155, 218, 0.25); border-radius: 6px; padding: 4px 10px; font-size: 10px; font-weight: 800; color: #38BDF8; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 14px;">
                      DUAL-MARKET TRADING DESK
                    </div>
                    <h1 class="mobile-h1" style="font-size: 28px; line-height: 36px; font-weight: 800; color: #FFFFFF; letter-spacing: -0.6px; margin-bottom: 12px;">
                      Welcome to Calm Capital,<br />
                      <span style="color: #38BDF8;">${htmlName}!</span>
                    </h1>
                    <p style="font-size: 14.5px; line-height: 24px; color: #94A3B8; margin: 0; font-weight: 400;">
                      Your single destination for disciplined Indian IPO forensics and quantitative Forex trading intelligence. Your personalized workspace and hero tools are ready to explore.
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- HERO FEATURES SECTION (Multi-PAN, Live GMP, Forex Journal, Forex News) -->
          <tr>
            <td style="padding: 0 40px 16px 40px;" class="mobile-p-6">
              
              <div style="font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 1.5px; color: #64748B; margin-bottom: 16px;">
                YOUR CORE TRADING DESK FEATURES
              </div>

              <!-- Feature 1: Multi-PAN Allotment Vault -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #071120; border: 1px solid rgba(255, 255, 255, 0.07); border-radius: 16px; margin-bottom: 14px; overflow: hidden;">
                <tr>
                  <td style="padding: 22px 24px;" class="mobile-p-4">
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                      <tr>
                        <td align="left" valign="middle" style="padding-bottom: 8px;">
                          <span style="display: inline-block; background-color: rgba(16, 185, 129, 0.12); border-radius: 6px; padding: 2px 8px; font-size: 9.5px; font-weight: 800; color: #34D399; text-transform: uppercase; letter-spacing: 0.8px;">
                            FAMILY ALLOTMENT &bull; 1-CLICK CHECK
                          </span>
                        </td>
                      </tr>
                      <tr>
                        <td valign="top">
                          <span style="font-size: 16px; font-weight: 700; color: #FFFFFF; display: block; margin-bottom: 6px; line-height: 22px;">
                            Multi-PAN Family Allotment Vault
                          </span>
                          <span style="font-size: 13px; line-height: 21px; color: #94A3B8; display: block;">
                            Save your entire family's PAN profiles once. Check IPO allotment status across all major registrars (<strong style="color: #E2E8F0;">Link Intime, KFintech, Bigshare</strong>) in one single click without retyping PAN numbers.
                          </span>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <!-- Feature 2: Live GMP & IPO Forensics -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #071120; border: 1px solid rgba(255, 255, 255, 0.07); border-radius: 16px; margin-bottom: 14px; overflow: hidden;">
                <tr>
                  <td style="padding: 22px 24px;" class="mobile-p-4">
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                      <tr>
                        <td align="left" valign="middle" style="padding-bottom: 8px;">
                          <span style="display: inline-block; background-color: rgba(245, 158, 11, 0.12); border-radius: 6px; padding: 2px 8px; font-size: 9.5px; font-weight: 800; color: #FBBF24; text-transform: uppercase; letter-spacing: 0.8px;">
                            PRIMARY MARKETS &bull; REAL-TIME GMP
                          </span>
                        </td>
                      </tr>
                      <tr>
                        <td valign="top">
                          <span style="font-size: 16px; font-weight: 700; color: #FFFFFF; display: block; margin-bottom: 6px; line-height: 22px;">
                            Live GMP &amp; Subscription Multiple Intelligence
                          </span>
                          <span style="font-size: 13px; line-height: 21px; color: #94A3B8; display: block;">
                            Live Grey Market Premium (GMP) trends, Kostak rates, subject-to-sauda estimates, and institutional QIB/HNI subscription demand tracking for both Mainboard and SME public issues.
                          </span>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <!-- Feature 3: Discipline Forex Trading Journal -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #071120; border: 1px solid rgba(255, 255, 255, 0.07); border-radius: 16px; margin-bottom: 14px; overflow: hidden;">
                <tr>
                  <td style="padding: 22px 24px;" class="mobile-p-4">
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                      <tr>
                        <td align="left" valign="middle" style="padding-bottom: 8px;">
                          <span style="display: inline-block; background-color: rgba(28, 155, 218, 0.12); border-radius: 6px; padding: 2px 8px; font-size: 9.5px; font-weight: 800; color: #38BDF8; text-transform: uppercase; letter-spacing: 0.8px;">
                            DISCIPLINE JOURNAL &bull; R:R METRICS
                          </span>
                        </td>
                      </tr>
                      <tr>
                        <td valign="top">
                          <span style="font-size: 16px; font-weight: 700; color: #FFFFFF; display: block; margin-bottom: 6px; line-height: 22px;">
                            Private Discipline Forex Journal
                          </span>
                          <span style="font-size: 13px; line-height: 21px; color: #94A3B8; display: block;">
                            Audit your trades with mathematical precision. Track session expectancy, automated risk-to-reward (R:R) modeling, and emotional composure across prop firm account challenges ($5,000 to $200,000).
                          </span>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <!-- Feature 4: Live Forex News & Macro Catalyst Desk -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #071120; border: 1px solid rgba(255, 255, 255, 0.07); border-radius: 16px; overflow: hidden;">
                <tr>
                  <td style="padding: 22px 24px;" class="mobile-p-4">
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                      <tr>
                        <td align="left" valign="middle" style="padding-bottom: 8px;">
                          <span style="display: inline-block; background-color: rgba(168, 85, 247, 0.12); border-radius: 6px; padding: 2px 8px; font-size: 9.5px; font-weight: 800; color: #C084FC; text-transform: uppercase; letter-spacing: 0.8px;">
                            MACRO DESK &bull; LIVE FEEDS
                          </span>
                        </td>
                      </tr>
                      <tr>
                        <td valign="top">
                          <span style="font-size: 16px; font-weight: 700; color: #FFFFFF; display: block; margin-bottom: 6px; line-height: 22px;">
                            Live Forex News &amp; Economic Calendar
                          </span>
                          <span style="font-size: 13px; line-height: 21px; color: #94A3B8; display: block;">
                            Real-time macroeconomic feeds, high-impact news catalysts, central bank benchmark policy rates (RBI Repo, US Fed, ECB, BoE), and zero-latency position sizing calculators.
                          </span>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

            </td>
          </tr>

          <!-- PRIMARY ACTION: Launch Your Trading Desk -->
          <tr>
            <td align="center" style="padding: 20px 40px 24px 40px;" class="mobile-p-6">
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" class="mobile-btn" style="margin: 0 auto;">
                <tr>
                  <td align="center" style="border-radius: 14px; background: linear-gradient(135deg, #10B981 0%, #1C9BDA 100%); box-shadow: 0 12px 28px -6px rgba(28, 155, 218, 0.35);">
                    <a href="https://calmcapital.space" target="_blank" style="display: inline-block; padding: 16px 42px; font-size: 15px; font-weight: 800; color: #FFFFFF; text-decoration: none; border-radius: 14px; letter-spacing: 0.3px;">
                      Launch Your Trading Desk &rarr;
                    </a>
                  </td>
                </tr>
              </table>
              <span style="display: block; font-size: 11px; color: #64748B; margin-top: 14px; text-align: center;">
                Direct workspace URL: <a href="https://calmcapital.space" target="_blank" style="color: #38BDF8; text-decoration: underline;">https://calmcapital.space</a>
              </span>
            </td>
          </tr>

          <!-- INSTAGRAM COMMUNITY CARD (Prominent with @calmcapital_space handle) -->
          <tr>
            <td style="padding: 0 40px 28px 40px;" class="mobile-p-6">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background: linear-gradient(135deg, rgba(225, 48, 108, 0.08) 0%, rgba(28, 155, 218, 0.08) 100%); border: 1px solid rgba(225, 48, 108, 0.25); border-radius: 16px; overflow: hidden;">
                <tr>
                  <td style="padding: 20px 24px;" class="mobile-p-4">
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                      <tr>
                        <td width="36" valign="middle" style="padding-right: 14px;">
                          <div style="width: 36px; height: 36px; border-radius: 10px; background: linear-gradient(45deg, #f09433 0%, #e6683c 25%, #dc2743 50%, #cc2366 75%, #bc1888 100%); text-align: center; line-height: 36px; font-size: 18px; color: #FFFFFF;">
                            &#x1F4F7;
                          </div>
                        </td>
                        <td valign="middle">
                          <span style="font-size: 14px; font-weight: 700; color: #FFFFFF; display: block; margin-bottom: 2px;">
                            Follow Us on Instagram: <a href="https://www.instagram.com/calmcapital_space?utm_source=qr" target="_blank" style="color: #E1306C; text-decoration: underline;">@calmcapital_space</a>
                          </span>
                          <span style="font-size: 12px; line-height: 18px; color: #94A3B8; display: block;">
                            Daily IPO GMP updates, listing gain alerts, economic calendar insights, and market analytics.
                          </span>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- SECURITY REASSURANCE BADGE -->
          <tr>
            <td style="padding: 0 40px 32px 40px;" class="mobile-p-6">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #040914; border: 1px dashed rgba(255, 255, 255, 0.12); border-radius: 14px; overflow: hidden;">
                <tr>
                  <td valign="middle" style="padding: 16px 20px;">
                    <span style="font-size: 12px; line-height: 19px; color: #94A3B8; display: block;">
                      &#x1F512; <strong style="color: #E2E8F0;">Security Confirmation:</strong> Signed in with <strong>${htmlEmail || "your Google Account"}</strong> via Google OAuth 2.0 at ${htmlTime}. Calm Capital maintains zero passwords and will never share or sell your private journal or PAN records.
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- REGULATORY DISCLAIMERS & MINIMALIST FOOTER -->
          <tr>
            <td style="padding: 30px 40px 38px 40px; background-color: #040812; border-top: 1px solid rgba(255, 255, 255, 0.05);" class="mobile-p-6">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                
                <!-- Quick Navigation Links with Instagram handle -->
                <tr>
                  <td align="center" style="padding-bottom: 22px;">
                    <a href="https://calmcapital.space" target="_blank" style="color: #94A3B8; font-size: 12px; font-weight: 600; margin: 0 12px;">calmcapital.space</a>
                    <span style="color: #334155;">&bull;</span>
                    <a href="mailto:yash@calmcapital.space" style="color: #1C9BDA; font-size: 12px; font-weight: 600; margin: 0 12px;">yash@calmcapital.space</a>
                    <span style="color: #334155;">&bull;</span>
                    <a href="https://www.instagram.com/calmcapital_space?utm_source=qr" target="_blank" style="color: #E1306C; font-size: 12px; font-weight: 700; margin: 0 12px;">Instagram @calmcapital_space</a>
                  </td>
                </tr>

                <!-- SEBI & RBI FEMA Regulatory Disclosures -->
                <tr>
                  <td style="font-size: 11px; line-height: 18px; color: #475569; text-align: left; padding-bottom: 12px;">
                    <strong style="color: #64748B;">SEBI Regulatory Status:</strong> Calm Capital is an independent informational and research platform. We are not registered with the Securities and Exchange Board of India (SEBI) as investment advisers or research analysts. Information provided on the platform, including Grey Market Premiums (GMP) and subscription figures, is for educational and analytical purposes only and should not be construed as financial advice.
                  </td>
                </tr>
                <tr>
                  <td style="font-size: 11px; line-height: 18px; color: #475569; text-align: left; padding-bottom: 22px;">
                    <strong style="color: #64748B;">Forex &amp; RBI FEMA Compliance:</strong> Currency metrics, economic calendars, and discipline journals are strictly for simulation and mathematical modeling. Under RBI circulars and FEMA regulations, Indian residents are prohibited from trading foreign currencies on unapproved electronic platforms and may only trade permitted currency pairs on recognized Indian exchanges (NSE/BSE).
                  </td>
                </tr>

                <!-- Copyright -->
                <tr>
                  <td align="center" style="font-size: 11px; color: #64748B; padding-top: 16px; border-top: 1px solid rgba(255, 255, 255, 0.04);">
                    &copy; ${new Date().getFullYear()} Calm Capital. Designed by Discipline. All rights reserved.
                  </td>
                </tr>
              </table>
            </td>
          </tr>

        </table>
        <!-- /Main Email Container -->

      </td>
    </tr>
  </table>

</body>
</html>`;

  const text = `Welcome to Calm Capital, ${displayName}!

Your single destination for disciplined Indian IPO forensics and quantitative Forex trading intelligence.

HERO FEATURES ON YOUR TRADING DESK:
1. Multi-PAN Family Allotment Vault: Save family PANs once and check batch IPO allotments across Link Intime, KFintech, and Bigshare in 1 single click.
2. Live GMP & Subscription Tracker: Real-time Grey Market Premiums, Kostak rates, subject-to-sauda estimates, and institutional QIB/HNI subscription demand.
3. Private Discipline Forex Journal: Audit trade expectancy, calculate automatic R:R modeling, and track execution composure across prop firm accounts ($5k to $200k).
4. Live Forex News & Economic Calendar: High-impact macro events, central bank benchmark policy rates (RBI, US Fed, ECB, BoE), and live economic calendars.

Follow us on Instagram: https://instagram.com/calmcapital_space (Handle: @calmcapital_space)

Launch your trading desk: https://calmcapital.space

Security Confirmation: Signed in via Google OAuth 2.0 at ${formattedTime}.
Official Contact: yash@calmcapital.space

Disclaimer: Calm Capital is an independent educational platform. Not SEBI registered financial advisory.
© ${new Date().getFullYear()} Calm Capital. Designed by Discipline.`;

  return { subject, html, text };
}