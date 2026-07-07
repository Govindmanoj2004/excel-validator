import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';

export interface ValidationError {
  row: number;
  issues: string[];
}

export interface UploadResult {
  totalRows: number;
  valid: boolean;
  errors: ValidationError[];
  data: Record<string, unknown>[];
}

@Injectable({ providedIn: 'root' })
export class UploadService {
  private readonly apiUrl = 'http://localhost:3000/api/upload';

  constructor(private http: HttpClient) {}

  uploadExcel(file: File): Observable<UploadResult> {
    const formData = new FormData();
    formData.append('file', file);
    return this.http.post<UploadResult>(this.apiUrl, formData);
  }
}
