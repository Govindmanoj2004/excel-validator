import { CommonModule } from '@angular/common';
import { Component, computed, effect, ElementRef, inject, signal, ViewChild } from '@angular/core';
import { gsap } from 'gsap';
import { UploadResult, UploadService } from '../services/upload.service';

type UploadStatus = 'idle' | 'selected' | 'validating' | 'done';

interface StatCell {
  label: string;
  value: number;
  tone?: 'default' | 'warn';
}

@Component({
  selector: 'app-upload',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './upload.html',
  styleUrl: './upload.scss',
})
export class Upload {
  @ViewChild('fileInput') fileInputRef!: ElementRef<HTMLInputElement>;

  /** Decorative column letters for the spreadsheet ruler — purely visual. */
  readonly ruler = ['A', 'B', 'C', 'D', 'E', 'F'];

  private readonly hostEl = inject<ElementRef<HTMLElement>>(ElementRef);

  status = signal<UploadStatus>('idle');
  selectedFile = signal<File | null>(null);
  result = signal<UploadResult | null>(null);
  errorMessage = signal<string | null>(null);

  fileName = computed(() => this.selectedFile()?.name ?? '');
  fileSize = computed(() => {
    const file = this.selectedFile();
    if (!file) return '';
    const kb = file.size / 1024;
    return kb < 1024 ? `${kb.toFixed(1)} KB` : `${(kb / 1024).toFixed(1)} MB`;
  });

  private readonly validRows = computed(() => {
    const res = this.result();
    if (!res) return 0;
    return Math.max(res.totalRows - res.errors.length, 0);
  });

  private readonly columnsChecked = computed(() => {
    const res = this.result();
    if (!res || !Array.isArray(res.data) || !res.data.length) return 0;
    return Object.keys(res.data[0] as Record<string, unknown>).length;
  });

  /**
   * Everything rendered in the "validation summary" grid. Add more entries here
   * as the backend starts returning more validation data (e.g. duplicate rows,
   * warnings, blank cells) — the template and styling already support any number
   * of cells.
   */
  stats = computed<StatCell[]>(() => {
    const res = this.result();
    if (!res) return [];

    const cells: StatCell[] = [
      { label: 'Total rows', value: res.totalRows },
      { label: 'Valid rows', value: this.validRows() },
      {
        label: 'Rows with errors',
        value: res.errors.length,
        tone: res.errors.length ? 'warn' : 'default',
      },
    ];

    const columns = this.columnsChecked();
    if (columns) {
      cells.push({ label: 'Columns checked', value: columns });
    }

    // Forward-compatible: if the API starts returning a `warnings` array,
    // surface it automatically without any further changes.
    const maybeWarnings = (res as unknown as { warnings?: unknown[] }).warnings;
    if (Array.isArray(maybeWarnings) && maybeWarnings.length) {
      cells.push({ label: 'Warnings', value: maybeWarnings.length, tone: 'warn' });
    }

    return cells;
  });

  constructor(private uploadService: UploadService) {
    // Entrance animation whenever the visible state changes shape (dropzone <-> file chip).
    effect(() => {
      const currentStatus = this.status();
      queueMicrotask(() => this.animateStatusEnter(currentStatus));
    });

    // Reveal animation for the result banner, stats grid and error list, plus a
    // quick count-up on every numeric stat.
    effect(() => {
      const res = this.result();
      if (res) queueMicrotask(() => this.animateResults());
    });
  }

  openFilePicker(): void {
    if (this.status() === 'validating') return;

    const trigger = this.hostEl.nativeElement.querySelector<HTMLElement>('.icon-trigger');
    if (trigger) {
      gsap.fromTo(trigger, { scale: 0.9 }, { scale: 1, duration: 0.25, ease: 'back.out(3)' });
    }

    this.fileInputRef.nativeElement.click();
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;

    this.selectedFile.set(file);
    this.result.set(null);
    this.errorMessage.set(null);
    this.status.set(file ? 'selected' : 'idle');
  }

  clearFile(): void {
    this.fadeOutCurrentState(() => {
      this.selectedFile.set(null);
      this.result.set(null);
      this.errorMessage.set(null);
      this.status.set('idle');
      if (this.fileInputRef) {
        this.fileInputRef.nativeElement.value = '';
      }
    });
  }

  onValidate(): void {
    const file = this.selectedFile();
    if (!file) {
      this.errorMessage.set('Choose a spreadsheet before validating.');
      return;
    }

    const btn = this.hostEl.nativeElement.querySelector<HTMLElement>('.validate-btn');
    if (btn) {
      gsap.to(btn, { scale: 0.97, duration: 0.1, yoyo: true, repeat: 1, ease: 'power1.inOut' });
    }

    this.status.set('validating');
    this.errorMessage.set(null);
    this.result.set(null);

    this.uploadService.uploadExcel(file).subscribe({
      next: (res) => {
        this.result.set(res);
        this.status.set('done');
      },
      error: (err) => {
        this.errorMessage.set(err?.error?.error || 'Validation failed. Is the server running?');
        this.status.set('done');
      },
    });
  }

  /** Fades out whatever is currently on screen before the signals reset it, so the
   *  card never just "pops" back to empty. */
  private fadeOutCurrentState(after: () => void): void {
    const host = this.hostEl.nativeElement;
    const targets = host.querySelectorAll(
      '.file-chip, .validate-btn, .banner, .stats-grid, .errors, .preview, .reset-btn',
    );

    if (!targets.length) {
      after();
      return;
    }

    gsap.to(targets, {
      opacity: 0,
      y: -6,
      duration: 0.18,
      stagger: 0.02,
      ease: 'power1.in',
      onComplete: after,
    });
  }

  private animateStatusEnter(status: UploadStatus): void {
    const host = this.hostEl.nativeElement;

    if (status === 'idle') {
      const dropzone = host.querySelector<HTMLElement>('.dropzone');
      if (dropzone) {
        gsap.fromTo(
          dropzone,
          { opacity: 0, y: 6 },
          { opacity: 1, y: 0, duration: 0.3, ease: 'power2.out' },
        );
      }
      return;
    }

    if (status === 'selected') {
      const chip = host.querySelector<HTMLElement>('.file-chip');
      const btn = host.querySelector<HTMLElement>('.validate-btn');
      if (chip) {
        gsap.fromTo(
          chip,
          { opacity: 0, y: 8 },
          { opacity: 1, y: 0, duration: 0.3, ease: 'power2.out' },
        );
      }
      if (btn) {
        gsap.fromTo(
          btn,
          { opacity: 0, y: 8 },
          { opacity: 1, y: 0, duration: 0.3, delay: 0.05, ease: 'power2.out' },
        );
      }
    }
  }

  private animateResults(): void {
    const host = this.hostEl.nativeElement;
    const banner = host.querySelector<HTMLElement>('.banner:not(.banner--error-message)');
    const cells = host.querySelectorAll<HTMLElement>('.stat-cell');
    const rows = host.querySelectorAll<HTMLElement>('.errors__item');

    if (banner) {
      gsap.fromTo(
        banner,
        { opacity: 0, y: -6 },
        { opacity: 1, y: 0, duration: 0.35, ease: 'power2.out' },
      );
    }

    if (cells.length) {
      gsap.fromTo(
        cells,
        { opacity: 0, y: 10 },
        { opacity: 1, y: 0, duration: 0.4, stagger: 0.06, delay: 0.1, ease: 'power2.out' },
      );

      // Count each stat up from 0 to its real value instead of just appearing.
      cells.forEach((cell, i) => {
        const valueEl = cell.querySelector<HTMLElement>('.stat-cell__value');
        if (!valueEl) return;
        const target = Number(valueEl.dataset['value'] ?? '0');
        const counter = { value: 0 };
        gsap.to(counter, {
          value: target,
          duration: 0.6,
          delay: 0.15 + i * 0.06,
          ease: 'power1.out',
          onUpdate: () => {
            valueEl.textContent = Math.round(counter.value).toString();
          },
        });
      });
    }

    if (rows.length) {
      gsap.fromTo(
        rows,
        { opacity: 0, x: -8 },
        { opacity: 1, x: 0, duration: 0.3, stagger: 0.04, delay: 0.25, ease: 'power2.out' },
      );
    }
  }
}
