export class DomToMarkdownSerializer {
  public static serialize(element: HTMLElement): string {
    const clone = element.cloneNode(true) as HTMLElement;
    this.transformTables(clone);
    this.transformCodeBlocks(clone);
    this.transformImagesAndAttachments(clone);
    this.transformLists(clone);
    this.transformFormatting(clone);

    return (clone.innerText || clone.textContent || "")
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

      const rawCode = codeClone.textContent || "";
      const markdownCode = `\n\`\`\`${language}\n${rawCode.replace(/^\n+|\n+$/g, "")}\n\`\`\`\n`;

      const replacement = document.createElement("div");
      replacement.innerText = markdownCode;
      pre.replaceWith(replacement);
    }
  }

  private static transformTables(root: HTMLElement): void {
    const tables = Array.from(root.querySelectorAll("table"));

    for (const table of tables) {
      const rows = Array.from(table.querySelectorAll("tr"));
      if (rows.length === 0) continue;

      const markdownRows: string[] = [];
      let columnCount = 0;

      rows.forEach((row, rowIndex) => {
        const cells = Array.from(row.querySelectorAll("th, td"));
        if (cells.length === 0) return;

        columnCount = Math.max(columnCount, cells.length);
        const cellTexts = cells.map((cell) => {
          return (cell.textContent || "").replace(/\|/g, "\\|").replace(/\n/g, " ").trim();
        });

        markdownRows.push(`| ${cellTexts.join(" | ")} |`);

        if (rowIndex === 0) {
          const separator = Array(cells.length).fill("---").join(" | ");
          markdownRows.push(`| ${separator} |`);
        }
      });

      const replacement = document.createElement("div");
      replacement.innerText = `\n\n${markdownRows.join("\n")}\n\n`;
      table.replaceWith(replacement);
    }
  }

  private static transformImagesAndAttachments(root: HTMLElement): void {
    const images = Array.from(root.querySelectorAll("img"));

    for (const img of images) {
      const alt = (img.getAttribute("alt") || "").trim();
      const src = (img.getAttribute("src") || "").trim();
      const isGenerated = img.classList.contains("generated-image") || img.closest("[data-testid*='image-generation']");

      let token = "";
      if (isGenerated || alt.length > 30) {
        token = `\n[AI GENERATED IMAGE: "${alt}"]\n`;
      } else if (alt.length > 0) {
        token = `\n[IMAGE: ${alt}]\n`;
      } else if (src.length > 0 && !src.startsWith("data:")) {
        token = `\n[IMAGE EMBED: ${src.slice(0, 100)}]\n`;
      }

      const replacement = document.createElement("span");
      replacement.innerText = token;
      img.replaceWith(replacement);
    }

    const attachmentChips = Array.from(
      root.querySelectorAll("[data-testid*='attachment'], [class*='file-pill'], [class*='attachment']")
    );

    for (const chip of attachmentChips) {
      const fileName = (chip.textContent || "").trim();
      if (fileName.length > 0 && fileName.length < 100) {
        const replacement = document.createElement("span");
        replacement.innerText = `\n[UPLOADED ATTACHMENT: "${fileName}"]\n`;
        chip.replaceWith(replacement);
      }
    }
  }

  private static transformLists(root: HTMLElement): void {
    const lists = Array.from(root.querySelectorAll("ul, ol"));

    for (const list of lists) {
      const isOrdered = list.tagName.toLowerCase() === "ol";
      const items = Array.from(list.children).filter((c) => c.tagName.toLowerCase() === "li");
      const listTexts: string[] = [];

      items.forEach((item, idx) => {
        const prefix = isOrdered ? `${idx + 1}. ` : "- ";
        const itemText = (item.textContent || "").trim();
        listTexts.push(`${prefix}${itemText}`);
      });

      const replacement = document.createElement("div");
      replacement.innerText = `\n${listTexts.join("\n")}\n`;
      list.replaceWith(replacement);
    }
  }

  private static transformFormatting(root: HTMLElement): void {
    root.querySelectorAll("strong, b").forEach((el) => {
      const text = (el.textContent || "").trim();
      if (text) {
        el.textContent = `**${text}**`;
      }
    });

    root.querySelectorAll("em, i").forEach((el) => {
      const text = (el.textContent || "").trim();
      if (text) {
        el.textContent = `*${text}*`;
      }
    });

    root.querySelectorAll("blockquote").forEach((el) => {
      const text = (el.textContent || "").trim();
      if (text) {
        el.textContent = `\n> ${text.replace(/\n/g, "\n> ")}\n`;
      }
    });
  }
}