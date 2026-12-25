import { createFileRoute, Link } from "@tanstack/react-router";
import { Shell } from "../components/shell";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "私隱政策 | 屯門前鋒會 幼鋒會" },
      {
        name: "description",
        content: "屯門前鋒會 幼鋒會網站、iOS 應用程式及 Android 應用程式的私隱政策。",
      },
    ],
  }),
  component: PrivacyPage,
});

function PrivacyPage() {
  return (
    <Shell>
      <article className="page privacy">
        <h1 className="page-title">私隱政策</h1>
        <p className="privacy-meta">生效日期：2026年12月25日</p>
        <p>
          本政策說明基督復臨安息日會屯門教會屬下的屯門前鋒會 幼鋒會（下稱「本會」）如何處理{" "}
          <a href="https://tuenmunpathfinder.com">tuenmunpathfinder.com</a>
          {" "}網站、iOS 應用程式「屯門前鋒會 幼鋒會」，以及日後推出的 Android 應用程式所涉及的資料。本政策同時供 Google Play 與 Apple App Store 使用。
        </p>

        <section>
          <h2>1. 負責單位與聯絡方法</h2>
          <p>資料使用者：屯門前鋒會 幼鋒會／基督復臨安息日會屯門教會</p>
          <ul>
            <li>地址：屯門山景邨景榮樓21-30號地下，山景綜合青少年服務中心</li>
            <li>
              電郵：<a href="mailto:info@tuenmunpathfinder.com">info@tuenmunpathfinder.com</a>
            </li>
            <li>
              電話：<a href="tel:+85224626122">+852 2462-6122</a>
              {" / "}
              <a href="tel:+85265721493">+852 6572-1493</a>
            </li>
            <li>
              網上表格：<Link to="/contact">聯絡我們</Link>
            </li>
          </ul>
        </section>

        <section>
          <h2>2. 我們收集哪些資料</h2>
          <p>本會只收集營運網站與應用程式所需的資料。</p>
          <h3>會員帳號</h3>
          <p>
            相簿、影片下載，以及網站的幼鋒會榮譽證頁需要登入。會員帳號由本會分配，網站與應用程式不設自行註冊。登入由 Clerk 處理。帳號資料可包括姓名、電郵地址、登入識別碼，以及登入狀態。
          </p>
          <h3>聯絡查詢</h3>
          <p>如果你使用聯絡表單，我們會收集你填寫的姓名、電郵、電話與訊息內容，用來回覆查詢。</p>
          <h3>應用程式通知</h3>
          <p>
            如果你允許通知，應用程式會把推送識別碼、通知環境，以及你選擇接收的通知類別（靈修、通告、日程、相簿、影片、其他）送到本會伺服器，用來傳送你選擇的通知。你可以在應用程式內關閉個別類別，或在系統設定關閉通知。
          </p>
          <h3>技術資料</h3>
          <p>
            網站與應用程式運作時，伺服器可能處理 IP 位址、瀏覽器或裝置類型、請求時間與錯誤紀錄。登入與防止濫用表格時，可能使用必要的 Cookie 或類似技術。
          </p>
          <h3>我們不會收集的資料</h3>
          <p>本會不會出售個人資料，不會用個人資料做廣告追蹤，也不會要求通訊錄、精確位置、麥克風或相機權限來提供現有功能。</p>
        </section>

        <section>
          <h2>3. 資料用途</h2>
          <ul>
            <li>提供通告、日程、影片、靈修、相簿與榮譽證內容</li>
            <li>確認會員登入，並限制只有已登入會員可查看相簿或下載影片</li>
            <li>傳送你選擇接收的應用程式通知</li>
            <li>回覆聯絡查詢</li>
            <li>維持網站與應用程式安全、防止濫用，並排除故障</li>
          </ul>
        </section>

        <section>
          <h2>4. 第三方服務</h2>
          <p>本會使用以下服務來營運網站與應用程式。這些服務只會在提供相關功能所需的範圍內處理資料，並須提供與本政策相符的保護：</p>
          <ul>
            <li>Clerk：會員登入與帳號管理</li>
            <li>Cloudflare：網站寄存、資料庫、防護與圖片處理</li>
            <li>Google Cloud Storage：相簿檔案儲存</li>
            <li>Apple Push Notification service：iOS 推送通知</li>
            <li>Firebase Cloud Messaging：Android 推送通知</li>
            <li>Mux：活動影片播放</li>
            <li>YouTube 與 SoundCloud：每日靈修影片與音訊播放</li>
            <li>Resend：寄出聯絡表單電郵</li>
            <li>Cloudflare Turnstile：防止聯絡表單被自動濫用</li>
          </ul>
          <p>
            播放 YouTube、SoundCloud 或 Mux 內容時，相關服務可能按其自身政策處理播放所需的技術資料。本會網站亦有 Instagram 與 WhatsApp 連結；你開啟這些連結後，即離開本會網站或應用程式。
          </p>
        </section>

        <section>
          <h2>5. 兒童與青少年</h2>
          <p>
            本會服務對象包括幼鋒會（一般為 6 至 9 歲）與前鋒會（一般為 10 至 15 歲）隊員，以及家長、監護人與導師。會員帳號由本會分配，兒童不會在網站或應用程式自行註冊。如家長或監護人對子女資料有疑問，請用上述方法聯絡本會。
          </p>
        </section>

        <section id="delete">
          <h2>6. 保存、查閱與刪除</h2>
          <p>
            會員帳號會保存至本會刪除該帳號，或你要求刪除而本會完成處理為止。推送識別碼與通知選擇會保存至該裝置不再接收通知、識別碼失效，或你要求刪除。聯絡查詢會保存至回覆完成及本會處理相關紀錄所需的合理期間。技術紀錄只保存運作與安全所需的期間。
          </p>
          <p>
            你可以要求查閱、更正或刪除你的個人資料，也可以要求本會刪除會員帳號。請電郵
            <a href="mailto:info@tuenmunpathfinder.com"> info@tuenmunpathfinder.com</a>
            ，或使用
            <Link to="/contact"> 聯絡我們</Link>
            表格，並註明你的姓名、登入電郵與要求。即使已刪除應用程式，仍可用這個方法提出要求。本會核實身份後，會在合理時間內處理。刪除帳號後，你將不能再登入查看相簿。法律要求保留的資料除外。
          </p>
          <p>你可以隨時在裝置系統設定撤回通知許可。撤回後，應用程式其他不需通知的功能仍可使用。</p>
        </section>

        <section>
          <h2>7. 保安</h2>
          <p>
            網站以 HTTPS 傳送資料。會員登入由 Clerk 處理。本會只讓需要處理相關工作的人員接觸會員資料。互聯網傳送不能保證絕對安全，但本會會採取合理措施保護資料。
          </p>
        </section>

        <section>
          <h2>8. 政策更新</h2>
          <p>如本政策有重要更改，本會會更新本頁的生效日期。繼續使用網站或應用程式，即表示你知悉更新後的政策。</p>
        </section>

        <section lang="en" className="privacy-en">
          <h2>Privacy Policy (English)</h2>
          <p className="privacy-meta">Effective date: 25 December 2026</p>
          <p>
            This policy explains how Tuen Mun Pathfinder and Adventurer Club of the Tuen Mun Church of the Seventh-day Adventist Church (“the Club”) handles information for
            <a href="https://tuenmunpathfinder.com"> tuenmunpathfinder.com</a>, the iOS app, and the Android app. It is the privacy policy for both Google Play and the Apple App Store.
          </p>
          <h3>Who we are</h3>
          <p>
            Tuen Mun Pathfinder and Adventurer Club / Tuen Mun Seventh-day Adventist Church, G/F, Units 21-30, King Wing House, Shan King Estate, Tuen Mun. Email:
            <a href="mailto:info@tuenmunpathfinder.com"> info@tuenmunpathfinder.com</a>. Phone: +852 2462-6122 / +852 6572-1493.
          </p>
          <h3>Information we collect</h3>
          <p>
            Member accounts are assigned by the Club. The website and apps do not offer public sign-up. Sign-in is handled by Clerk and may include name, email address, account identifier, and session state. Sign-in is required for albums, video downloads, and the website honors page. The contact form collects the name, email, phone number, and message you submit. If you allow notifications, the app sends a push token, environment, and your chosen topics to the Club server. Servers may process IP address, device or browser type, request time, and error logs. Necessary cookies or similar technologies may be used for sign-in and abuse prevention.
          </p>
          <p>The Club does not sell personal data, does not use personal data for advertising tracking, and does not request contacts, precise location, microphone, or camera access for current features.</p>
          <h3>How we use information</h3>
          <p>We use information to provide club content, confirm member sign-in, send chosen notifications, reply to enquiries, and keep the website and apps secure.</p>
          <h3>Service providers</h3>
          <p>
            We use Clerk, Cloudflare, Google Cloud Storage, Apple Push Notification service, Firebase Cloud Messaging, Mux, YouTube, SoundCloud, Resend, and Cloudflare Turnstile. These providers process data only as needed to provide their service and must protect it consistently with this policy. Opening Instagram or WhatsApp takes you to those services.
          </p>
          <h3>Children</h3>
          <p>
            The Club serves Adventurers aged about 6 to 9, Pathfinders aged about 10 to 15, and their parents, guardians, and leaders. Member accounts are assigned by the Club. Children do not create accounts themselves. Parents or guardians may contact the Club about a child’s information.
          </p>
          <h3>Retention and deletion</h3>
          <p>
            Account data is kept until the Club deletes the account or completes a deletion request. Push tokens and topic choices are kept until the device no longer receives notifications, the token expires, or you ask us to delete them. You may request access, correction, or deletion of your personal data, including account deletion, by emailing
            <a href="mailto:info@tuenmunpathfinder.com"> info@tuenmunpathfinder.com</a> or using the contact form, even if you have uninstalled the app. After we verify the request, we will handle it within a reasonable time. After account deletion, album sign-in will no longer work, except for information we must keep by law. You can withdraw notification permission in system settings at any time.
          </p>
          <h3>Security and changes</h3>
          <p>The website uses HTTPS. We will update the effective date on this page if this policy changes in an important way.</p>
        </section>
      </article>
    </Shell>
  );
}
