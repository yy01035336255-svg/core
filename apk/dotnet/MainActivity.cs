using Android.App;
using Android.OS;
using Android.Widget;

namespace CSharpApp;

/// <summary>
/// تطبيق أندرويد أصلي بلغة C# (.NET for Android).
/// واجهة بسيطة: عنوان + زرار + نص بيرجع من C#.
/// </summary>
[Activity(Label = "C# App", MainLauncher = true, Exported = true)]
public class MainActivity : Activity
{
    protected override void OnCreate(Bundle? savedInstanceState)
    {
        base.OnCreate(savedInstanceState);

        var layout = new LinearLayout(this) { Orientation = Orientation.Vertical };
        layout.SetPadding(48, 96, 48, 48);

        var title = new TextView(this) { Text = "تطبيق C# أصلي" };
        var output = new TextView(this) { Text = "اضغط الزرار" };
        var button = new Button(this) { Text = "اضغط" };
        button.Click += (_, _) => output.Text = "رد من C# — ١ + ١ = 2";

        layout.AddView(title);
        layout.AddView(button);
        layout.AddView(output);

        SetContentView(layout);
    }
}
