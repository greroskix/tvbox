# Recebe comandos seguros de mouse e teclado pela entrada padrao e os repassa ao Windows.
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.IO;
using System.Runtime.InteropServices;

public static class Injetor {
  [StructLayout(LayoutKind.Sequential)]
  struct MOUSEINPUT { public int dx; public int dy; public int data; public uint flags; public uint time; public IntPtr extra; }
  [StructLayout(LayoutKind.Sequential)]
  struct KEYBDINPUT { public ushort vk; public ushort scan; public uint flags; public uint time; public IntPtr extra; }
  [StructLayout(LayoutKind.Explicit)]
  struct UNIAO { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
  [StructLayout(LayoutKind.Sequential)]
  struct INPUT { public uint type; public UNIAO u; }

  [DllImport("user32.dll", SetLastError = true)]
  static extern uint SendInput(uint n, INPUT[] e, int tam);

  static void Mouse(int dx, int dy, int data, uint flags) {
    INPUT i = new INPUT(); i.type = 0;
    i.u.mi.dx = dx; i.u.mi.dy = dy; i.u.mi.data = data; i.u.mi.flags = flags;
    SendInput(1, new INPUT[] { i }, Marshal.SizeOf(typeof(INPUT)));
  }
  static void Tecla(ushort vk, ushort scan, uint flags) {
    INPUT i = new INPUT(); i.type = 1;
    i.u.ki.vk = vk; i.u.ki.scan = scan; i.u.ki.flags = flags;
    SendInput(1, new INPUT[] { i }, Marshal.SizeOf(typeof(INPUT)));
  }
  static uint Estendida(ushort vk) {
    return (vk >= 0x21 && vk <= 0x2E) || (vk >= 0xA6 && vk <= 0xB7) ? 1u : 0u;
  }

  public static void Rodar() {
    StreamReader e = new StreamReader(Console.OpenStandardInput());
    Console.Out.WriteLine("pronto"); Console.Out.Flush();
    string l;
    while ((l = e.ReadLine()) != null) {
      try {
        string[] p = l.Split(' ');
        if (p[0] == "m") Mouse(int.Parse(p[1]), int.Parse(p[2]), 0, 0x0001);
        else if (p[0] == "w") Mouse(0, 0, int.Parse(p[1]), 0x0800);
        else if (p[0] == "b") {
          bool dir = p[1] == "r", baixo = p[2] == "1";
          Mouse(0, 0, 0, dir ? (baixo ? 0x0008u : 0x0010u) : (baixo ? 0x0002u : 0x0004u));
        } else if (p[0] == "k") {
          ushort vk = ushort.Parse(p[1]);
          Tecla(vk, 0, Estendida(vk) | (p[2] == "1" ? 0u : 2u));
        }
      } catch (Exception) { }
    }
  }
}
'@
[Injetor]::Rodar()
