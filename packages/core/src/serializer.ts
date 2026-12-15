import type { Role } from "./types.js";

export class DomToMarkdownSerializer {
  private static readonly FILENAME_REGEX = /^[\w\-. ()[\]]+\.(pdf|docx?|xlsx?|pptx?|txt|csv|json|xml|md|rtf|odt|zip)(\s*\([^)]+\)|\s+\d+(\.\d+)?\s*(KB|MB|B))?$/i;

  public static preserveDocumentElements(container: HTMLElement, role: Role): void {
    const label = role === "user" ? "UPLOADED DOCUMENT" : "RECEIVED DOCUMENT";

    const explicitNodes = Array.from(
      container.querySelectorAll(
        "uploader-file-preview, file-chip, [data-test-id*='file'], [data-testid*='attachment'], [data-testid*='file'], [class*='file-preview'], [class*='file-chip'], [class*='file-pill'], [class*='file-card'], [class*='attachment'], a[download], a[href^='sandbox:'], a[href^='blob:']"
      )
    );

    for (const node of explicitNodes) {
      if (!node.isConnected || node.querySelector("pre, table")) continue;
      const href = (node.getAttribute("href") || "").trim();
      const rawName = (
        node.getAttribute("download") ||
        node.getAttribute("title") ||
        node.getAttribute("aria-label") ||
        node.textContent ||
        ""
      ).replace(/\s+/g, " ").trim();

      if (rawName.length > 0 && rawName.length < 95 && !rawName.includes("?")) {
        const replacement = document.createElement("span");
        replacement.setAttribute("data-cb-preserved", "true");
        const suffix = href && (href.startsWith("sandbox:") || href.startsWith("blob:")) ? ` (${href})` : "";
        replacement.textContent = `\n\n[${label}: "${rawName}"${suffix}]\n\n`;
        node.replaceWith(replacement);
      }
    }

    const candidateLeafNodes = Array.from(container.querySelectorAll("button, a, div, span"));
    for (const node of candidateLeafNodes) {
      if (!node.isConnected || node.querySelector("pre, p, ul, ol, table, div")) continue;
      const candidateName = (
        node.getAttribute("title") ||
        node.getAttribute("download") ||
        node.textContent ||
        ""
      ).replace(/\s+/g, " ").trim();

      if (candidateName.length > 0 && candidateName.length < 100 && this.FILENAME_REGEX.test(candidateName)) {
        const replacement = document.createElement("span");
        replacement.setAttribute("data-cb-preserved", "true");
        replacement.textContent = `\n\n[${label}: "${candidateName}"]\n\n`;
        node.replaceWith(replacement);
      }
    }
  }

  public static serialize(element: HTMLElement): string {
    const clone = element.cloneNode(true) as HTMLElement;
    clone.querySelectorAll(".katex-mathml, annotation, [class*='math-inline'] annotation").forEach((n) => n.remove());
    this.transformCodeBlocks(clone);
    this.transformTables(clone);
    this.transformDocumentsAndArtifacts(clone);
    this.transformImagesAndAttachments(clone);
    this.transformLists(clone);
    this.transformHeadingsAndBreaks(clone);
    this.transformFormatting(clone);

    return (clone.textContent || "")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  private static transformCodeBlocks(root: HTMLElement): void {
    const preBlocks = Array.from(root.querySelectorAll("pre"));

    for (const pre of preBlocks) {
      const codeEl = pre.querySelector("code") || pre;
      const classAttr = codeEl.getAttribute("class") || pre.getAttribute("class") || "";
      const langMatch = classAttr.match(/language-([a-zA-Z0-9_-]+)/i);
      const language = langMatch ? langMatch[1] : (pre.getAttribute("data-language") || "");

      const codeClone = codeEl.cloneNode(true) as HTMLElement;
      codeClone.querySelectorAll("button, [class*='copy'], [class*='header'], svg").forEach((n) => n.remove());
      codeClone.querySelectorAll("br").forEach((br) => br.replaceWith(document.createTextNode("\n")));
      codeClone.querySelectorAll("div, p, [class*='line']").forEach((lineEl) => {
        if ((lineEl.textContent || "").length > 0) {
          lineEl.append(document.createTextNode("\n"));
        }
      });

      const rawCode = codeClone.textContent || "";
      const markdownCode = `\n\n\`\`\`${language}\n${rawCode.replace(/^\n+|\n+$/g, "")}\n\`\`\`\n\n`;

      const replacement = document.createElement("span");
      replacement.setAttribute("data-cb-preserved", "true");
      replacement.textContent = markdownCode;
      pre.replaceWith(replacement);
    }
  }

  private static transformTables(root: HTMLElement): void {
    const tables = Array.from(root.querySelectorAll("table"));

    for (const table of tables) {
      const rows = Array.from(table.querySelectorAll("tr"));
      if (rows.length === 0) continue;

      const markdownRows: string[] = [];

      rows.forEach((row, rowIndex) => {
        const cells = Array.from(row.querySelectorAll("th, td"));
        if (cells.length === 0) return;

        const cellTexts = cells.map((cell) => {
          return (cell.textContent || "").replace(/\|/g, "\\|").replace(/\s+/g, " ").trim();
        });

        markdownRows.push(`| ${cellTexts.join(" | ")} |`);

        if (rowIndex === 0) {
          const separator = Array(cells.length).fill("---").join(" | ");
          markdownRows.push(`| ${separator} |`);
        }
      });

      const replacement = document.createElement("span");
      replacement.setAttribute("data-cb-preserved", "true");
      replacement.textContent = `\n\n${markdownRows.join("\n")}\n\n`;
      table.replaceWith(replacement);
    }
  }

  private static transformDocumentsAndArtifacts(root: HTMLElement): void {
    const downloadLinks = Array.from(
      root.querySelectorAll("a[download], a[href^='sandbox:'], a[href^='blob:']")
    );

    for (const link of downloadLinks) {
      const href = (link.getAttribute("href") || "").trim();
      const downloadName = (link.getAttribute("download") || link.textContent || "file").trim();
      const replacement = document.createElement("span");
      replacement.setAttribute("data-cb-preserved", "true");
      replacement.textContent = `\n\n[RECEIVED DOCUMENT: "${downloadName}" (${href})]\n\n`;
      link.replaceWith(replacement);
    }

    const artifactCards = Array.from(
      root.querySelectorAll("[class*='artifact-block'], [data-testid*='artifact'], [class*='file-card']")
    );

    for (const card of artifactCards) {
      if (card.querySelector("pre, [data-cb-preserved]")) continue;
      const title = (card.textContent || "").replace(/\s+/g, " ").trim();
      if (title.length > 0 && title.length < 100 && !title.includes("?")) {
        const replacement = document.createElement("span");
        replacement.setAttribute("data-cb-preserved", "true");
        replacement.textContent = `\n\n[DOCUMENT ARTIFACT: "${title}"]\n\n`;
        card.replaceWith(replacement);
      }
    }
  }

  private static transformImagesAndAttachments(root: HTMLElement): void {
    const images = Array.from(root.querySelectorAll("img"));

    for (const img of images) {
      const alt = (img.getAttribute("alt") || "").trim();
      const src = (img.getAttribute("src") || "").trim();

      if (src.includes("favicons?") || src.includes("favicon.") || src.endsWith(".svg")) {
        img.remove();
        continue;
      }

      const isGenerated = img.classList.contains("generated-image") || Boolean(img.closest("[data-testid*='image-generation']"));

      let token = "";
      if (isGenerated || alt.length > 30) {
        token = `\n\n[AI GENERATED IMAGE: "${alt}"]\n\n`;
      } else if (alt.length > 0) {
        token = `\n\n[IMAGE: ${alt}]\n\n`;
      } else if (src.length > 0 && !src.startsWith("data:")) {
        token = `\n\n[IMAGE EMBED: ${src.slice(0, 100)}]\n\n`;
      }

      const replacement = document.createElement("span");
      replacement.setAttribute("data-cb-preserved", "true");
      replacement.textContent = token;
      img.replaceWith(replacement);
    }

    const attachmentChips = Array.from(
      root.querySelectorAll("[data-testid*='attachment'], [data-testid*='file'], [class*='file-pill'], [class*='attachment']")
    );

    for (const chip of attachmentChips) {
      if (chip.querySelector("pre, [data-cb-preserved]")) continue;
      const fileName = (chip.textContent || "").replace(/\s+/g, " ").trim();
      if (fileName.length > 0 && fileName.length < 95 && !fileName.includes("?")) {
        const replacement = document.createElement("span");
        replacement.setAttribute("data-cb-preserved", "true");
        replacement.textContent = `\n\n[UPLOADED DOCUMENT: "${fileName}"]\n\n`;
        chip.replaceWith(replacement);
      }
    }
  }

  private static transformLists(root: HTMLElement): void {
    const lists = Array.from(root.querySelectorAll("ul, ol")).reverse();

    for (const list of lists) {
      if (list.closest("[data-cb-preserved]")) continue;
      const isOrdered = list.tagName.toLowerCase() === "ol";
      const items = Array.from(list.children).filter((c) => c.tagName.toLowerCase() === "li");
      const listTexts: string[] = [];

      items.forEach((item, idx) => {
        const prefix = isOrdered ? `${idx + 1}. ` : "- ";
        const itemText = (item.textContent || "").replace(/\n+/g, " ").trim();
        if (itemText) {
          listTexts.push(`${prefix}${itemText}`);
        }
      });

      const replacement = document.createElement("span");
      replacement.setAttribute("data-cb-preserved", "true");
      replacement.textContent = `\n\n${listTexts.join("\n")}\n\n`;
      list.replaceWith(replacement);
    }
  }

  private static transformHeadingsAndBreaks(root: HTMLElement): void {
    root.querySelectorAll("br").forEach((br) => {
      br.replaceWith(document.createTextNode("\n"));
    });

    root.querySelectorAll("hr").forEach((hr) => {
      hr.replaceWith(document.createTextNode("\n\n---\n\n"));
    });

    root.querySelectorAll("h1, h2, h3, h4, h5, h6").forEach((heading) => {
      if (heading.closest("[data-cb-preserved]")) return;
      const level = Number(heading.tagName.substring(1));
      const hashes = "#".repeat(Math.min(Math.max(level, 1), 6));
      const text = (heading.textContent || "").replace(/\s+/g, " ").trim();
      if (text) {
        heading.textContent = `\n\n${hashes} ${text}\n\n`;
      }
    });

    root.querySelectorAll("p, blockquote").forEach((block) => {
      if (block.closest("[data-cb-preserved]")) return;
      if (block.tagName.toLowerCase() === "blockquote") {
        const text = (block.textContent || "").trim();
        if (text) {
          block.textContent = `\n\n> ${text.replace(/\n/g, "\n> ")}\n\n`;
        }
      } else {
        block.prepend(document.createTextNode("\n\n"));
        block.append(document.createTextNode("\n\n"));
      }
    });

    root.querySelectorAll("div").forEach((div) => {
      if (div.closest("[data-cb-preserved]")) return;
      if (div.childElementCount === 0 && (div.textContent || "").trim().length > 0) {
        div.prepend(document.createTextNode("\n"));
        div.append(document.createTextNode("\n"));
      } else if (div.querySelector("p, pre, table, ul, ol, h1, h2, h3")) {
        div.prepend(document.createTextNode("\n"));
        div.append(document.createTextNode("\n"));
      }
    });
  }

  private static transformFormatting(root: HTMLElement): void {
    root.querySelectorAll("strong, b").forEach((el) => {
      if (el.closest("[data-cb-preserved]")) return;
      const text = (el.textContent || "").trim();
      if (text && !text.startsWith("**")) {
        el.textContent = `**${text}**`;
      }
    });

    root.querySelectorAll("em, i").forEach((el) => {
      if (el.closest("[data-cb-preserved]")) return;
      const text = (el.textContent || "").trim();
      if (text && !text.startsWith("*")) {
        el.textContent = `*${text}*`;
      }
    });

    root.querySelectorAll("code").forEach((el) => {
      if (el.closest("[data-cb-preserved]") || el.closest("pre")) return;
      const text = (el.textContent || "").trim();
      if (text) {
        el.textContent = `\`${text}\``;
      }
    });
  }
}