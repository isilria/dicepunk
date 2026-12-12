using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace DicePunk
{
    /// <summary>
    /// 게임 화면 전체가 웹(HTML5 canvas)이고, 이 폼은 WebView2 껍데기일 뿐이다.
    /// web 폴더 파일은 exe에 내장되어 있고, https://dicepunk.local/ 가상 주소로 서빙한다.
    /// (파일 풀기·별도 서버 없이 localStorage 등도 정상 동작)
    /// </summary>
    public class MainForm : Form
    {
        private const string Host = "https://dicepunk.local/";
        private static readonly Color Bg = Color.FromArgb(23, 18, 14);

        private readonly WebView2 _web = new WebView2();
        private readonly Dictionary<string, string> _res = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

        public MainForm()
        {
            Text = "다이스펑크 (DICEPUNK)";
            try { using (var st = System.Reflection.Assembly.GetExecutingAssembly().GetManifestResourceStream("DicePunk.ico")) { if (st != null) Icon = new System.Drawing.Icon(st); } } catch { }
            ClientSize = new Size(1180, 760);
            MinimumSize = new Size(820, 600);
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Bg;

            _web.Dock = DockStyle.Fill;
            _web.DefaultBackgroundColor = Bg;
            Controls.Add(_web);

            IndexResources();
            Load += async (s, e) => await InitWebAsync();
        }

        // 내장 리소스 이름("web/js\data.js" 등)을 "js/data.js" 형태로 정규화해서 찾아 둔다.
        private void IndexResources()
        {
            var asm = Assembly.GetExecutingAssembly();
            foreach (var name in asm.GetManifestResourceNames())
            {
                var n = name.Replace('\\', '/');
                if (n.StartsWith("web/", StringComparison.OrdinalIgnoreCase))
                    _res[n.Substring(4)] = name;
            }
        }

        private async System.Threading.Tasks.Task InitWebAsync()
        {
            try
            {
                var dataDir = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "DicePunk", "WebView2");
                var env = await CoreWebView2Environment.CreateAsync(null, dataDir);
                await _web.EnsureCoreWebView2Async(env);

                var core = _web.CoreWebView2;
                core.Settings.AreDefaultContextMenusEnabled = false;
                core.Settings.IsStatusBarEnabled = false;
                core.Settings.IsZoomControlEnabled = false;
#if DEBUG
                core.Settings.AreDevToolsEnabled = true;
#else
                core.Settings.AreDevToolsEnabled = false;
#endif
                core.AddWebResourceRequestedFilter(Host + "*", CoreWebView2WebResourceContext.All);
                core.WebResourceRequested += OnWebResourceRequested;
                core.Navigate(Host + "index.html");
            }
            catch (Exception ex)
            {
                // WebView2 런타임이 없을 때 등 (웹 화면 자체를 못 띄우는 경우라 어쩔 수 없이 기본 상자 사용)
                MessageBox.Show("게임 화면을 열 수 없습니다.\nMicrosoft Edge WebView2 런타임이 필요합니다.\n\n" + ex.Message,
                    "다이스펑크", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                Close();
            }
        }

        private void OnWebResourceRequested(object sender, CoreWebView2WebResourceRequestedEventArgs e)
        {
            var env = _web.CoreWebView2.Environment;
            var uri = new Uri(e.Request.Uri);
            var path = Uri.UnescapeDataString(uri.AbsolutePath.TrimStart('/'));
            if (path.Length == 0) path = "index.html";

            string resName;
            if (!_res.TryGetValue(path, out resName))
            {
                e.Response = env.CreateWebResourceResponse(null, 404, "Not Found", "");
                return;
            }
            Stream stream = Assembly.GetExecutingAssembly().GetManifestResourceStream(resName);
            var headers = "Content-Type: " + MimeOf(path) + "\r\nCache-Control: no-store";
            e.Response = env.CreateWebResourceResponse(stream, 200, "OK", headers);
        }

        private static string MimeOf(string path)
        {
            switch (Path.GetExtension(path).ToLowerInvariant())
            {
                case ".html": return "text/html; charset=utf-8";
                case ".js":   return "text/javascript; charset=utf-8";
                case ".css":  return "text/css; charset=utf-8";
                case ".json": return "application/json; charset=utf-8";
                case ".png":  return "image/png";
                case ".svg":  return "image/svg+xml";
                case ".ttf":  return "font/ttf";
                case ".otf":  return "font/otf";
                case ".woff": return "font/woff";
                case ".woff2":return "font/woff2";
                default:      return "application/octet-stream";
            }
        }
    }
}
