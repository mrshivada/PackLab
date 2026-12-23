<div align="center">

# PackLab

**All-in-one client-side Minecraft modpack toolkit.**  
Convert, analyze, and troubleshoot your modpacks right in the browser — powered by the **Modrinth API v2**.

<p>
  <a href="https://mrshivada.github.io/PackLab/">
    <img src="https://img.shields.io/badge/Live_Demo-Launch_PackLab-2ea043?style=for-the-badge&logo=githubpages&logoColor=white" alt="Live Demo" />
  </a>
  <a href="https://github.com/mrshivada/PackLab/issues">
    <img src="https://img.shields.io/badge/Issues-Report_Bug-d73a4a?style=for-the-badge&logo=github&logoColor=white" alt="Report Bug" />
  </a>
  <img src="https://img.shields.io/badge/Client--Side-100%25-0969da?style=for-the-badge&logo=javascript&logoColor=white" alt="Client Side" />
  <img src="https://img.shields.io/badge/API-Modrinth_v2-1bd96a?style=for-the-badge&logo=modrinth&logoColor=white" alt="Modrinth API v2" />
  <img src="https://img.shields.io/badge/License-MIT-8b949e?style=for-the-badge" alt="MIT License" />
</p>

[Live Demo](https://mrshivada.github.io/PackLab/) · [Features](#-features) · [Roadmap](#-roadmap) · [Project Structure](#-project-structure) · [Getting Started](#-getting-started)

</div>

---

## About

**PackLab** *(formerly PackConverter)* is a zero-install, browser-based utility suite built for Minecraft players, modpack creators, and server administrators.  

Everything runs **100% client-side** inside your browser — no backend servers, no uploads, and your files never leave your device.

> **Migration Notice:** Looking for the old **PackConverter** URL (`mrshivada.github.io/pack-converter/`)? That repository now automatically redirects here.

---

## ✨ Features

### Available Now

| Feature | Description |
| :--- | :--- |
| **Modpack Converter** | Upload `.zip`, `.rar`, or `.mrpack` modpacks and convert them across Minecraft versions and loaders (**Fabric**, **NeoForge**, **Forge**, **Quilt**). |
| **Smart Mod Identification** | Automatically resolves mods using file hashes and filenames via the **Modrinth API v2**. |
| **Fast Parallel Downloads** | Built-in concurrent worker pool (`CONCURRENCY = 5`) for rapid mod fetching and `.zip` packaging. |
| **Persistent History** | Keeps your last 5 conversions locally using **IndexedDB** so your downloads survive page refreshes. |
| **Quick Target Chips** | One-click presets for popular versions (`1.21.4`, `1.21.1`, `1.2
