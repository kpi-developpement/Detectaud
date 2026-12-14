"""
Detectaud — Script d'entraînement de votre propre modèle IA anti-fraude (CamemBERT 100% Local)
==============================================================================================

Ce script entraîne (fine-tune) un modèle français `almanach/camembert-base` sur VOS propres
appels annotés depuis l'interface Detectaud (boutons "Confirmer Fraude" / "Faux Positif"),
exportés au format JSONL via `GET /api/dataset/export.jsonl`.

Format attendu de chaque ligne du fichier JSONL :
  {"text": "transcription complète de l'appel...", "label": 1}  # 1 = FRAUDE, 0 = LEGITIME

Utilisation :
  pip install -r requirements-training.txt
  python training/train_camembert_fraud.py \
      --dataset ./kyntus_annotated_calls.jsonl \
      --output-dir ./models/kyntus-fraud-camembert \
      --epochs 4

Une fois entraîné, FastAPI détecte et charge automatiquement `./models/kyntus-fraud-camembert` !
Aucune donnée ne quitte votre serveur.
"""

import argparse
import json
import os
from typing import List, Dict

import numpy as np
from datasets import Dataset
from sklearn.metrics import accuracy_score, f1_score, precision_score, recall_score
from transformers import (
    AutoModelForSequenceClassification,
    AutoTokenizer,
    Trainer,
    TrainingArguments,
)


def load_jsonl(path: str) -> List[Dict]:
    rows = []
    with open(path, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            obj = json.loads(line)
            text = str(obj.get("text", "")).strip()
            label = int(obj.get("label", 0))
            if text:
                rows.append({"text": text, "label": label})
    if len(rows) < 10:
        raise ValueError(
            f"Dataset trop petit ({len(rows)} appels). Annotez au moins 50 à 300 appels dans Detectaud avant l'entraînement."
        )
    return rows


def compute_metrics(eval_pred):
    logits, labels = eval_pred
    preds = np.argmax(logits, axis=-1)
    return {
        "accuracy": accuracy_score(labels, preds),
        "f1": f1_score(labels, preds, zero_division=0),
        "precision": precision_score(labels, preds, zero_division=0),
        "recall": recall_score(labels, preds, zero_division=0),
    }


def main():
    parser = argparse.ArgumentParser(description="Fine-tune CamemBERT for Kyntus Fraud Detection")
    parser.add_argument("--dataset", required=True, help="Path to exported JSONL dataset")
    parser.add_argument(
        "--base-model",
        default="almanach/camembert-base",
        help="Base French pretrained Transformer model",
    )
    parser.add_argument(
        "--output-dir",
        default="./models/kyntus-fraud-camembert",
        help="Directory where the fine-tuned model will be saved",
    )
    parser.add_argument("--epochs", type=int, default=4)
    parser.add_argument("--batch-size", type=int, default=8)
    parser.add_argument("--lr", type=float, default=2e-5)
    args = parser.parse_args()

    rows = load_jsonl(args.dataset)
    dataset = Dataset.from_list(rows).train_test_split(test_size=0.2, seed=42)

    tokenizer = AutoTokenizer.from_pretrained(args.base_model)

    def tokenize_fn(batch):
        return tokenizer(batch["text"], truncation=True, padding="max_length", max_length=512)

    tokenized = dataset.map(tokenize_fn, batched=True)

    model = AutoModelForSequenceClassification.from_pretrained(
        args.base_model,
        num_labels=2,
        id2label={0: "CLEAN", 1: "FRAUD"},
        label2id={"CLEAN": 0, "FRAUD": 1},
    )

    training_args = TrainingArguments(
        output_dir=os.path.join(args.output_dir, "checkpoints"),
        eval_strategy="epoch",
        save_strategy="epoch",
        learning_rate=args.lr,
        per_device_train_batch_size=args.batch_size,
        per_device_eval_batch_size=args.batch_size,
        num_train_epochs=args.epochs,
        weight_decay=0.01,
        load_best_model_at_end=True,
        metric_for_best_model="f1",
        logging_steps=10,
    )

    trainer = Trainer(
        model=model,
        args=training_args,
        train_dataset=tokenized["train"],
        eval_dataset=tokenized["test"],
        compute_metrics=compute_metrics,
    )

    trainer.train()
    metrics = trainer.evaluate()
    print("=== Evaluation Metrics ===", metrics)

    os.makedirs(args.output_dir, exist_ok=True)
    model.save_pretrained(args.output_dir)
    tokenizer.save_pretrained(args.output_dir)
    print(f"Modèle Kyntus sauvegardé dans : {args.output_dir}")


if __name__ == "__main__":
    main()
