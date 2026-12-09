import fs from 'node:fs/promises';
import path from 'node:path';
const bib = '@inproceedings{probe, author={Ada Probe}, title={Benchmark proceedings}, booktitle={Example Conference}, year={2020}}\n@misc{archive,author={Alex Archive},title={Benchmark archive},year={2021}}';
const text = String.raw`\documentclass{article}
\usepackage{graphicx}
\title{Template validation}\author{Ada Probe}
\begin{document}\maketitle
\begin{abstract}Validation of a common manuscript across output formats.\end{abstract}
\section{Results}Prior work \cite{probe,archive}. Equation \ref{eq:probe}, Table \ref{tab:probe} and Figure \ref{fig:probe} describe the calibration.
\begin{equation}x=42\label{eq:probe}\end{equation}
\begin{table}[htbp]\centering\caption{Calibration measurements}\label{tab:probe}\begin{tabular}{lc}Sample&Value\\Alpha&42\end{tabular}\end{table}
\begin{figure}[htbp]\centering\includegraphics[width=28mm]{calibration.png}\caption{Calibration diagram}\label{fig:probe}\end{figure}
\bibliographystyle{plain}\bibliography{references}\end{document}`;
export async function createTemplateFixture(fixture) {
const source = path.join(fixture,'main.tex');
await fs.writeFile(source, text);
await fs.writeFile(path.join(fixture,'calibration.png'),Buffer.from('iVBORw0KGgoAAAANSUhEUgAAACUAAAATCAIAAACY31PkAAAAkElEQVR4nL3V0Q2AIAwEUDBMojPJGjqKc7iTs5wfTZBEqKWxvV89nlaIEUBwzOSJOXnLnv08wgqZrCXKdZy2XsGKRDGZZw8z8RgsSOZJ/WZ5SKJE/rzX35xfSIJx3nt3MSsKsa7H9+urzU0/4Mn7o1LDk4+lrshvfjzdwyqSguq19AEAYN5WuOTj/P0e7//tDfNYw0I10PRZAAAAAElFTkSuQmCC','base64'));
await fs.writeFile(path.join(fixture, 'references.bib'), bib);
return {source,text};
}
